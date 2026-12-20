import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import { AnnonceStatut } from '../../common/enums';
import { CategoriesService } from '../categories/categories.service';
import { PHOTO_STORAGE, PhotoStorage } from '../uploads/photo-storage';
import { thumb } from './annonce.mapper';
import { Annonce } from './annonce.entity';
import { CreateAnnonceDto, phone9 } from './dto/create-annonce.dto';
import { Photo } from './photo.entity';
import { slugify } from './slug';

export interface AnnonceCreee {
  id: string;
  slug: string;
  titre: string;
  statut: AnnonceStatut;
  /** false quand la même référence d'envoi avait déjà créé l'annonce (requête rejouée) */
  nouvelle: boolean;
}

export interface MonAnnonce {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  statut: AnnonceStatut;
  motifRejet: string | null;
  vues: number;
  createdAt: Date;
  /** Photo principale, taille d'origine */
  photo: string | null;
  /** Vignette 4:3 de la photo principale (catalogue, listes) */
  thumb: string | null;
  nbPhotos: number;
}

export const PHOTO_NOT_RECEIVED = 'Une photo n’a pas été reçue par le serveur : renvoyez-la.';

const invalid = (errors: Record<string, string>) =>
  new BadRequestException({ statusCode: 400, message: 'Certains champs sont invalides', errors });

@Injectable()
export class AnnoncesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly categories: CategoriesService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** POST /annonces : l'annonce part en modération (EN_ATTENTE). */
  async create(vendeurId: string, dto: CreateAnnonceDto): Promise<AnnonceCreee> {
    if (dto.clientRef) {
      const deja = await this.findByClientRef(vendeurId, dto.clientRef);
      if (deja) return deja;
    }

    if (!(await this.categories.findActiveById(dto.categorieId)))
      throw invalid({ categorieId: 'Choisissez une catégorie dans la liste' });

    const ids = dto.photos.map((p) => p.publicId);
    if (new Set(ids).size !== ids.length) throw invalid({ photos: 'La même photo est envoyée deux fois' });
    if (dto.photos.filter((p) => p.principale).length > 1)
      throw invalid({ photos: 'Une seule photo principale par annonce' });
    const urls: string[] = [];
    for (const photo of dto.photos) {
      const url = await this.storage.verify(vendeurId, photo);
      if (!url) throw invalid({ photos: PHOTO_NOT_RECEIVED });
      urls.push(url);
    }
    // Une seule photo principale : celle choisie, sinon la première.
    const principale = Math.max(
      0,
      dto.photos.findIndex((p) => p.principale),
    );

    try {
      return await this.db.transaction(async (m) => {
        const annonce = await m.getRepository(Annonce).save(
          m.getRepository(Annonce).create({
            slug: slugify(dto.titre),
            vendeurId,
            categorieId: dto.categorieId,
            titre: dto.titre,
            description: dto.description,
            etat: dto.etat,
            prix: dto.prix,
            negociable: dto.negociable ?? false,
            ville: dto.ville,
            quartier: dto.quartier,
            telephone: phone9(dto.telephone),
            whatsapp: dto.whatsapp ? phone9(dto.whatsapp) : null,
            marque: dto.marque ?? null,
            anneeAchat: dto.anneeAchat ?? null,
            couleur: dto.couleur ?? null,
            reference: dto.reference ?? null,
            statut: AnnonceStatut.EN_ATTENTE,
            clientRef: dto.clientRef ?? null,
          }),
        );
        await m.getRepository(Photo).insert(
          ids.map((publicId, position) => ({
            annonceId: annonce.id,
            publicId,
            url: urls[position],
            position,
            principale: position === principale,
          })),
        );
        return { id: annonce.id, slug: annonce.slug, titre: annonce.titre, statut: annonce.statut, nouvelle: true };
      });
    } catch (e) {
      // Deux envois simultanés avec la même référence : le second renvoie l'annonce du premier.
      if (dto.clientRef && e instanceof QueryFailedError && String(e.message).includes('uq_annonces_client_ref')) {
        const deja = await this.findByClientRef(vendeurId, dto.clientRef);
        if (deja) return deja;
      }
      throw e;
    }
  }

  private async findByClientRef(vendeurId: string, clientRef: string): Promise<AnnonceCreee | null> {
    const a = await this.db.getRepository(Annonce).findOne({ where: { vendeurId, clientRef } });
    return a ? { id: a.id, slug: a.slug, titre: a.titre, statut: a.statut, nouvelle: false } : null;
  }

  /** Annonces du vendeur connecté, plus récentes d'abord (liste détaillée et onglets : US-17). */
  async listMine(vendeurId: string): Promise<MonAnnonce[]> {
    const rows: Array<Omit<MonAnnonce, 'nbPhotos' | 'thumb'> & { nbPhotos: string }> = await this.db.query(
      `SELECT a.id, a.slug, a.titre, a.prix, a.statut, a.motif_rejet AS "motifRejet", a.vues, a.created_at AS "createdAt",
              (SELECT p.url FROM photos p WHERE p.annonce_id = a.id AND p.principale LIMIT 1) AS photo,
              (SELECT count(*) FROM photos p WHERE p.annonce_id = a.id) AS "nbPhotos"
         FROM annonces a WHERE a.vendeur_id = $1 ORDER BY a.created_at DESC`,
      [vendeurId],
    );
    return rows.map((r) => ({ ...r, thumb: thumb(r.photo), nbPhotos: Number(r.nbPhotos) }));
  }
}

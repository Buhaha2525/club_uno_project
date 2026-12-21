import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuthUser } from '../../common/auth/auth-user';
import { AdminAction, AdminEntite, AnnonceStatut, Role, UserStatut } from '../../common/enums';
import { AdminLog } from '../admin-logs/admin-log.entity';
import { User } from '../users/user.entity';
import { ACTION_FAITE, ActionStatut, transition } from './annonce-status';
import { StatutChangeDto } from './dto/statut.dto';
import { CategoriesService } from '../categories/categories.service';
import { PHOTO_STORAGE, PhotoStorage } from '../uploads/photo-storage';
import { CardRow, PublicRow, thumb, toCard, toPublicDetail } from './annonce.mapper';
import { conditionsRecherche, SEUIL_SIMILARITE } from './recherche';
import { Annonce } from './annonce.entity';
import { CreateAnnonceDto, phone9 } from './dto/create-annonce.dto';
import {
  AnnonceCreeeDto,
  AnnonceDetailDto,
  AnnoncePubliqueDto,
  MonAnnonceDto,
  PageAnnoncesDto,
} from './dto/annonce-response.dto';
import { QueryAnnoncesDto, Tri } from './dto/query-annonces.dto';
import { PhotoInputDto } from './dto/photo-input.dto';
import { Canal, ContactLinkDto } from './dto/contact.dto';
import { UpdateAnnonceDto } from './dto/update-annonce.dto';
import { Photo } from './photo.entity';
import { slugify } from './slug';

export type AnnonceCreee = AnnonceCreeeDto;
export type MonAnnonce = MonAnnonceDto;

export const PHOTO_NOT_RECEIVED = 'Une photo n’a pas été reçue par le serveur : renvoyez-la.';

export const ANNONCE_MESSAGES = {
  notFound: 'Annonce introuvable.',
  forbidden: 'Vous ne pouvez modifier que vos propres annonces.',
  supprimee: 'Annonce supprimée.',
  vendue: 'Une annonce vendue ne peut plus être modifiée.',
  empty: 'Aucune modification envoyée.',
  doublePhoto: 'La même photo est envoyée deux fois',
  deuxPrincipales: 'Une seule photo principale par annonce',
  categorie: 'Choisissez une catégorie dans la liste',
};

export const CONTACT_MESSAGES = { vendue: 'Ce produit n’est plus disponible.' };

/** Message WhatsApp pré-rempli (US-15). */
export const messageWhatsapp = (titre: string, lien: string) =>
  `Bonjour, je suis intéressé(e) par votre annonce « ${titre} » vue sur SecondTech Sn : ${lien}`;

export const annonceNotFound = () =>
  new NotFoundException({ code: 'ANNONCE_NOT_FOUND', message: ANNONCE_MESSAGES.notFound });

const invalid = (errors: Record<string, string>) =>
  new BadRequestException({ statusCode: 400, message: 'Certains champs sont invalides', errors });

@Injectable()
export class AnnoncesService {
  private readonly logger = new Logger(AnnoncesService.name);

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
      throw invalid({ categorieId: ANNONCE_MESSAGES.categorie });
    const photos = await this.resolvePhotos(vendeurId, dto.photos);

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
        await this.insertPhotos(m, annonce.id, photos);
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
         FROM annonces a WHERE a.vendeur_id = $1 ORDER BY a.created_at DESC, a.id DESC`,
      [vendeurId],
    );
    return rows.map((r) => ({ ...r, thumb: thumb(r.photo), nbPhotos: Number(r.nbPhotos) }));
  }

  /**
   * GET /annonces : catalogue public. Seules les annonces ACTIVE d'un vendeur ACTIF (un compte suspendu
   * masque ses annonces), plus récentes d'abord. Jamais le téléphone.
   * Filtres combinés en ET (US-11) : catégorie, état (neuf / occasion), fourchette de prix, ville, mot-clé.
   */
  async search(query: QueryAnnoncesDto): Promise<PageAnnoncesDto> {
    const { page = 1, limit = 20 } = query;
    const where = [`a.statut = 'ACTIVE'`, `u.statut = 'ACTIF'`];
    const params: unknown[] = [];
    if (query.categorie) {
      params.push(query.categorie);
      where.push(`c.slug = $${params.length}`);
    }
    if (query.etat === 'neuf') where.push(`a.etat = 'NEUF'`);
    if (query.etat === 'occasion') where.push(`a.etat <> 'NEUF'`);
    if (query.prixMin !== undefined) {
      params.push(query.prixMin);
      where.push(`a.prix >= $${params.length}`);
    }
    if (query.prixMax !== undefined) {
      params.push(query.prixMax);
      where.push(`a.prix <= $${params.length}`);
    }
    if (query.ville) {
      params.push(query.ville);
      where.push(`a.ville = $${params.length}`);
    }
    // Mot-clé (US-12) : chaque mot trouvé exactement, ou approximativement dans le titre.
    const recherche = query.q ? conditionsRecherche(query.q, params.length + 1) : null;
    if (recherche) {
      params.push(...recherche.params);
      where.push(...recherche.where);
    }
    const from = `FROM annonces a
        JOIN users u ON u.id = a.vendeur_id
        JOIN categories c ON c.id = a.categorie_id
       WHERE ${where.join(' AND ')}`;

    const ordre = ordreCatalogue(query.sort, recherche?.exact);

    return this.db.transaction(async (m) => {
      // Seuil de similarité de l'opérateur <<%, pour cette transaction seulement.
      if (recherche)
        await m.query(`SELECT set_config('pg_trgm.strict_word_similarity_threshold', $1, true)`, [
          String(SEUIL_SIMILARITE),
        ]);
      const [{ total }] = await m.query(`SELECT count(*)::int AS total ${from}`, params);
      const rows: CardRow[] = await m.query(
        `SELECT a.id, a.slug, a.titre, a.prix, a.etat, a.ville,
                COALESCE(a.publiee_le, a.created_at) AS "publieeLe",
                (SELECT p.url FROM photos p WHERE p.annonce_id = a.id AND p.principale LIMIT 1) AS photo
           ${from}
         ORDER BY ${ordre}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit],
      );
      return { items: rows.map(toCard), page, limit, total, hasMore: page * limit < total };
    });
  }

  /**
   * GET /annonces/:id : fiche produit publique (US-14). Visible par tous si l'annonce est ACTIVE ou VENDUE
   * et que son vendeur est actif ; sinon 404, sauf pour son vendeur ou un admin (aperçu).
   */
  async findPublic(id: string, viewer?: AuthUser): Promise<AnnoncePubliqueDto> {
    const [row]: (PublicRow & { vendeur_id: string; vendeur_statut: UserStatut })[] = await this.db.query(
      `SELECT a.id, a.slug, a.titre, a.prix, a.negociable, a.etat, a.ville, a.quartier, a.description,
              a.marque, a.annee_achat, a.couleur, a.reference, a.statut, a.publiee_le, a.vendeur_id,
              c.nom AS categorie_nom, c.slug AS categorie_slug,
              u.prenom AS vendeur_prenom, u.ville AS vendeur_ville, u.created_at AS membre_depuis, u.statut AS vendeur_statut,
              (SELECT count(*)::int FROM annonces x WHERE x.vendeur_id = a.vendeur_id AND x.statut = 'ACTIVE') AS annonces_actives
         FROM annonces a
         JOIN users u ON u.id = a.vendeur_id
         JOIN categories c ON c.id = a.categorie_id
        WHERE a.id = $1`,
      [id],
    );
    if (!row) throw annonceNotFound();
    const publique =
      [AnnonceStatut.ACTIVE, AnnonceStatut.VENDUE].includes(row.statut) && row.vendeur_statut === UserStatut.ACTIF;
    const autorise = viewer && (viewer.id === row.vendeur_id || viewer.role === Role.ADMIN);
    if (!publique && !autorise) throw annonceNotFound(); // même réponse qu'une annonce inexistante
    const photos: { url: string; principale: boolean }[] = await this.db.query(
      `SELECT url, principale FROM photos WHERE annonce_id = $1 ORDER BY principale DESC, position ASC`,
      [id],
    );
    return toPublicDetail(row, photos, !publique);
  }

  /**
   * POST /annonces/:id/contact (US-15) : lien WhatsApp (message pré-rempli, numéro WhatsApp du vendeur
   * s'il en a donné un) ou d'appel, pour une annonce en ligne seulement.
   */
  async contactLink(id: string, canal: Canal, siteUrl: string): Promise<ContactLinkDto> {
    const [a]: {
      titre: string;
      slug: string;
      statut: AnnonceStatut;
      telephone: string;
      whatsapp: string | null;
      vendeur_statut: UserStatut;
    }[] = await this.db.query(
      `SELECT a.titre, a.slug, a.statut, a.telephone, a.whatsapp, u.statut AS vendeur_statut
         FROM annonces a JOIN users u ON u.id = a.vendeur_id WHERE a.id = $1`,
      [id],
    );
    // Annonce non publique (en attente, rejetée, archivée, vendeur suspendu) : comme si elle n'existait pas.
    if (!a || a.vendeur_statut !== UserStatut.ACTIF || ![AnnonceStatut.ACTIVE, AnnonceStatut.VENDUE].includes(a.statut))
      throw annonceNotFound();
    if (a.statut === AnnonceStatut.VENDUE)
      throw new ConflictException({ code: 'ANNONCE_INDISPONIBLE', message: CONTACT_MESSAGES.vendue });
    if (canal === 'appel') return { url: `tel:+221${a.telephone}` };
    const lien = `${siteUrl}/annonce/${a.slug}-${id}`;
    return {
      url: `https://wa.me/221${a.whatsapp ?? a.telephone}?text=${encodeURIComponent(messageWhatsapp(a.titre, lien))}`,
    };
  }

  /** GET /vendeur/annonces/:id : détail complet, pour le propriétaire uniquement. */
  async getMine(vendeurId: string, id: string): Promise<AnnonceDetailDto> {
    const annonce = await this.db.getRepository(Annonce).findOne({ where: { id }, relations: { categorie: true } });
    if (!annonce) throw annonceNotFound();
    if (annonce.vendeurId !== vendeurId)
      throw new ForbiddenException({ code: 'ANNONCE_FORBIDDEN', message: ANNONCE_MESSAGES.forbidden });
    const photos = await this.db.getRepository(Photo).find({ where: { annonceId: id }, order: { position: 'ASC' } });
    return toDetail(annonce, photos);
  }

  /**
   * PATCH /annonces/:id : seuls les champs envoyés changent ; les photos envoyées remplacent les anciennes.
   * Toute modification renvoie l'annonce en modération (EN_ATTENTE) et efface le motif de rejet.
   */
  async update(vendeurId: string, id: string, dto: UpdateAnnonceDto): Promise<AnnonceDetailDto> {
    const changes = Object.entries(dto).filter(([, v]) => v !== undefined);
    if (!changes.length)
      throw new BadRequestException({ code: 'ANNONCE_EMPTY_UPDATE', message: ANNONCE_MESSAGES.empty });
    if (dto.categorieId && !(await this.categories.findActiveById(dto.categorieId)))
      throw invalid({ categorieId: ANNONCE_MESSAGES.categorie });

    await this.db.transaction(async (m) => {
      // Verrou : une vente ou une modération simultanée ne se croise pas avec la modification.
      const annonce = await m.getRepository(Annonce).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!annonce) throw annonceNotFound();
      if (annonce.vendeurId !== vendeurId)
        throw new ForbiddenException({ code: 'ANNONCE_FORBIDDEN', message: ANNONCE_MESSAGES.forbidden });
      if (annonce.statut === AnnonceStatut.VENDUE)
        throw new ConflictException({ code: 'ANNONCE_VENDUE', message: ANNONCE_MESSAGES.vendue });

      let photos: ResolvedPhoto[] | null = null;
      if (dto.photos) {
        // Les photos déjà sur l'annonce sont gardées telles quelles ; les nouvelles sont vérifiées.
        const actuelles = await m.getRepository(Photo).find({ where: { annonceId: id } });
        const urls = new Map(actuelles.map((p) => [p.publicId, p.url]));
        photos = await this.resolvePhotos(vendeurId, dto.photos, urls);
      }

      const set: Partial<Annonce> = {
        statut: AnnonceStatut.EN_ATTENTE,
        motifRejet: null,
      };
      if (dto.titre !== undefined) {
        set.titre = dto.titre;
        // Nouveau titre → nouveau slug, même suffixe : il reste unique et lisible.
        set.slug = slugify(dto.titre, annonce.slug.split('-').pop());
      }
      if (dto.categorieId !== undefined) set.categorieId = dto.categorieId;
      if (dto.etat !== undefined) set.etat = dto.etat;
      if (dto.description !== undefined) set.description = dto.description;
      if (dto.prix !== undefined) set.prix = dto.prix;
      if (dto.negociable !== undefined) set.negociable = dto.negociable;
      if (dto.ville !== undefined) set.ville = dto.ville;
      if (dto.quartier !== undefined) set.quartier = dto.quartier;
      if (dto.telephone !== undefined) set.telephone = phone9(dto.telephone);
      if (dto.whatsapp !== undefined) set.whatsapp = dto.whatsapp === null ? null : phone9(dto.whatsapp);
      if (dto.marque !== undefined) set.marque = dto.marque;
      if (dto.anneeAchat !== undefined) set.anneeAchat = dto.anneeAchat;
      if (dto.couleur !== undefined) set.couleur = dto.couleur;
      if (dto.reference !== undefined) set.reference = dto.reference;
      await m.getRepository(Annonce).update({ id }, set);

      if (photos) {
        await m.getRepository(Photo).delete({ annonceId: id });
        await this.insertPhotos(m, id, photos);
      }
    });
    return this.getMine(vendeurId, id);
  }

  /**
   * POST /annonces/:id/statut (US-18) : vendue, archiver, réactiver, selon le diagramme d'états
   * (annonce-status.ts). Propriétaire uniquement ; toute autre transition → 400 avec un message clair.
   */
  async changeStatut(vendeurId: string, id: string, action: ActionStatut): Promise<StatutChangeDto> {
    return this.db.transaction(async (m) => {
      // Verrou : une modération ou une modification simultanée ne se croise pas avec le changement.
      const annonce = await m.getRepository(Annonce).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!annonce) throw annonceNotFound();
      if (annonce.vendeurId !== vendeurId)
        throw new ForbiddenException({ code: 'ANNONCE_FORBIDDEN', message: ANNONCE_MESSAGES.forbidden });
      const t = transition(annonce.statut, action);
      if (!t.ok) throw new BadRequestException({ code: 'ANNONCE_TRANSITION_INVALIDE', message: t.message });

      const set: Partial<Annonce> = { statut: t.vers };
      if (t.vers === AnnonceStatut.VENDUE) set.vendueLe = new Date();
      // Réactivée : repasse en modération, sans motif de refus d'avant.
      if (t.vers === AnnonceStatut.EN_ATTENTE) set.motifRejet = null;
      await m.getRepository(Annonce).update({ id }, set);
      return { id, statut: t.vers, message: ACTION_FAITE[action] };
    });
  }

  /**
   * DELETE /annonces/:id (US-18) : suppression définitive, par son vendeur ou un admin (journalisée).
   * Les photos partent avec l'annonce (cascade) ; les fichiers sont ensuite effacés du stockage. Un échec
   * du stockage n'annule pas la suppression : il est seulement journalisé (fichier orphelin à nettoyer).
   */
  async remove(user: AuthUser, id: string): Promise<void> {
    const admin = user.role === Role.ADMIN;
    const publicIds = await this.db.transaction(async (m) => {
      const annonce = await m.getRepository(Annonce).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!annonce) throw annonceNotFound();
      if (annonce.vendeurId !== user.id && !admin)
        throw new ForbiddenException({ code: 'ANNONCE_FORBIDDEN', message: ANNONCE_MESSAGES.forbidden });
      const photos = await m.getRepository(Photo).find({ where: { annonceId: id } });
      await m.getRepository(Annonce).delete({ id });

      if (annonce.vendeurId !== user.id) {
        const a = await m.getRepository(User).findOne({ where: { id: user.id } });
        await m.getRepository(AdminLog).insert({
          adminId: user.id,
          adminNom: a ? `${a.prenom} ${a.nom}` : 'Admin',
          action: AdminAction.ANNONCE_SUPPRIMEE,
          entite: AdminEntite.ANNONCE,
          entiteId: id,
          details: { titre: annonce.titre, vendeurId: annonce.vendeurId, statut: annonce.statut },
        });
      }
      // Une photo encore utilisée par une autre annonce n'est pas effacée.
      const ids = photos.map((p) => p.publicId);
      const encore: Array<{ public_id: string }> = ids.length
        ? await m.query('SELECT DISTINCT public_id FROM photos WHERE public_id = ANY($1)', [ids])
        : [];
      const gardees = new Set(encore.map((r) => r.public_id));
      return ids.filter((p) => !gardees.has(p));
    });

    if (publicIds.length)
      await this.storage
        .remove(publicIds)
        .catch((e: Error) =>
          this.logger.warn(`Annonce ${id} supprimée, mais pas ses photos (${publicIds.join(', ')}) : ${e.message}`),
        );
  }

  /**
   * Photos envoyées → URL vérifiées, dans l'ordre, avec une seule principale (celle choisie, sinon la première).
   * `connues` : photos déjà sur l'annonce (modification), acceptées sans nouvelle vérification.
   */
  private async resolvePhotos(
    vendeurId: string,
    input: PhotoInputDto[],
    connues: Map<string, string> = new Map(),
  ): Promise<ResolvedPhoto[]> {
    const ids = input.map((p) => p.publicId);
    if (new Set(ids).size !== ids.length) throw invalid({ photos: ANNONCE_MESSAGES.doublePhoto });
    if (input.filter((p) => p.principale).length > 1) throw invalid({ photos: ANNONCE_MESSAGES.deuxPrincipales });
    const principale = Math.max(
      0,
      input.findIndex((p) => p.principale),
    );
    const out: ResolvedPhoto[] = [];
    for (const [position, photo] of input.entries()) {
      const url = connues.get(photo.publicId) ?? (await this.storage.verify(vendeurId, photo));
      if (!url) throw invalid({ photos: PHOTO_NOT_RECEIVED });
      out.push({ publicId: photo.publicId, url, position, principale: position === principale });
    }
    return out;
  }

  private insertPhotos(m: EntityManager, annonceId: string, photos: ResolvedPhoto[]) {
    return m.getRepository(Photo).insert(photos.map((p) => ({ ...p, annonceId })));
  }
}

interface ResolvedPhoto {
  publicId: string;
  url: string;
  position: number;
  principale: boolean;
}

function toDetail(a: Annonce, photos: Photo[]): AnnonceDetailDto {
  return {
    id: a.id,
    slug: a.slug,
    titre: a.titre,
    categorie: { id: a.categorie!.id, nom: a.categorie!.nom, slug: a.categorie!.slug },
    etat: a.etat,
    description: a.description,
    prix: a.prix,
    negociable: a.negociable,
    ville: a.ville,
    quartier: a.quartier,
    telephone: a.telephone,
    whatsapp: a.whatsapp,
    marque: a.marque,
    anneeAchat: a.anneeAchat,
    couleur: a.couleur,
    reference: a.reference,
    statut: a.statut,
    motifRejet: a.motifRejet,
    vues: a.vues,
    publieeLe: a.publieeLe,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    photos: photos.map((p) => ({
      publicId: p.publicId,
      url: p.url,
      thumb: thumb(p.url),
      position: p.position,
      principale: p.principale,
    })),
  };
}

/**
 * Ordre du catalogue (US-13). Toujours un ordre complet (date puis identifiant en dernier recours) :
 * la pagination ne saute ni ne répète aucune annonce, même à prix égal.
 * - recent : avec un mot-clé, d'abord les annonces où les mots sont trouvés tels quels (US-12) ;
 * - prix_asc / prix_desc : le prix d'abord, puis la plus récente à prix égal.
 */
export function ordreCatalogue(sort: Tri = 'recent', pertinence?: string): string {
  const recent = 'a.publiee_le DESC NULLS LAST, a.created_at DESC, a.id DESC';
  if (sort === 'prix_asc') return `a.prix ASC, ${recent}`;
  if (sort === 'prix_desc') return `a.prix DESC, ${recent}`;
  return pertinence ? `${pertinence} DESC, ${recent}` : recent;
}

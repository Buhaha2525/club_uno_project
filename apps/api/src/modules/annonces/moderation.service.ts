import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/auth/auth-user';
import { AdminAction, AdminEntite, AnnonceStatut } from '../../common/enums';
import { AdminLog } from '../admin-logs/admin-log.entity';
import { ModerationNotifier } from '../notifications/moderation-notifier';
import { User } from '../users/user.entity';
import { large, thumb } from './annonce.mapper';
import { Annonce } from './annonce.entity';
import { annonceNotFound } from './annonces.service';
import {
  AdminAnnonceDto,
  ModerationResultDto,
  PageAdminAnnoncesDto,
  QueryAdminAnnoncesDto,
} from './dto/moderation.dto';

export type Decision = 'valider' | 'rejeter';

const LIBELLES: Record<AnnonceStatut, string> = {
  EN_ATTENTE: 'En attente',
  ACTIVE: 'Active',
  VENDUE: 'Vendue',
  ARCHIVEE: 'Archivée',
  REJETEE: 'Rejetée',
};

export const MODERATION_MESSAGES = {
  validee: 'Annonce validée : elle est en ligne.',
  rejetee: 'Annonce rejetée : le vendeur verra le motif.',
  dejaModeree: (s: AnnonceStatut) => `Cette annonce a déjà été traitée (statut : ${LIBELLES[s]}).`,
};

interface Row {
  id: string;
  slug: string;
  titre: string;
  description: string;
  prix: number;
  negociable: boolean;
  etat: AdminAnnonceDto['etat'];
  ville: string;
  quartier: string;
  marque: string | null;
  annee_achat: number | null;
  statut: AnnonceStatut;
  motif_rejet: string | null;
  vues: number;
  created_at: Date;
  updated_at: Date;
  categorie_nom: string;
  categorie_slug: string;
  vendeur_id: string;
  vendeur_prenom: string;
  vendeur_nom: string;
  vendeur_ville: string;
  vendeur_statut: string;
  vendeur_depuis: Date;
  photos: Array<{ url: string; principale: boolean }> | null;
}

/**
 * Modération des annonces par l'admin (US-20) : file des annonces en attente, validation en un clic,
 * rejet avec motif. Chaque décision est journalisée dans la même transaction (US-23) puis annoncée
 * au vendeur (US-21). Une annonce déjà traitée (deux admins en même temps) → 409.
 */
@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly notifier: ModerationNotifier,
  ) {}

  /** File de modération : en attente, LES PLUS ANCIENNES D'ABORD ; autres statuts : récentes d'abord. */
  async list(query: QueryAdminAnnoncesDto): Promise<PageAdminAnnoncesDto> {
    const { statut = AnnonceStatut.EN_ATTENTE, page = 1, limit = 50 } = query;
    // « En attente depuis » = dernière création / modification / réactivation (updated_at).
    const ordre = statut === AnnonceStatut.EN_ATTENTE ? 'a.updated_at ASC, a.id ASC' : 'a.updated_at DESC, a.id DESC';
    const [rows, [{ total }]] = await Promise.all([
      this.db.query(
        `SELECT a.id, a.slug, a.titre, a.description, a.prix, a.negociable, a.etat, a.ville, a.quartier, a.marque,
                a.annee_achat, a.statut, a.motif_rejet, a.vues, a.created_at, a.updated_at,
                c.nom AS categorie_nom, c.slug AS categorie_slug,
                u.id AS vendeur_id, u.prenom AS vendeur_prenom, u.nom AS vendeur_nom, u.ville AS vendeur_ville,
                u.statut AS vendeur_statut, u.created_at AS vendeur_depuis,
                (SELECT json_agg(json_build_object('url', p.url, 'principale', p.principale)
                                 ORDER BY p.principale DESC, p.position ASC)
                   FROM photos p WHERE p.annonce_id = a.id) AS photos
           FROM annonces a
           JOIN users u ON u.id = a.vendeur_id
           JOIN categories c ON c.id = a.categorie_id
          WHERE a.statut = $1
          ORDER BY ${ordre}
          LIMIT $2 OFFSET $3`,
        [statut, limit, (page - 1) * limit],
      ) as Promise<Row[]>,
      this.db.query(`SELECT count(*)::int AS total FROM annonces WHERE statut = $1`, [statut]),
    ]);
    return { items: rows.map(toAdmin), total, page, limit };
  }

  /** Nombre d'annonces par statut (compteurs de l'écran de modération). */
  async compteParStatut(): Promise<Record<AnnonceStatut, number>> {
    const rows: Array<{ statut: AnnonceStatut; n: number }> = await this.db.query(
      `SELECT statut, count(*)::int AS n FROM annonces GROUP BY statut`,
    );
    const out = Object.fromEntries(Object.values(AnnonceStatut).map((s) => [s, 0])) as Record<AnnonceStatut, number>;
    rows.forEach((r) => (out[r.statut] = r.n));
    return out;
  }

  /** Valider (→ ACTIVE, publiée maintenant) ou rejeter avec motif (→ REJETEE). */
  async moderate(admin: AuthUser, id: string, decision: Decision, motif?: string): Promise<ModerationResultDto> {
    const r = await this.db.transaction(async (m) => {
      // Verrou : deux admins sur la même annonce → le second voit qu'elle est déjà traitée.
      const annonce = await m.getRepository(Annonce).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!annonce) throw annonceNotFound();
      if (annonce.statut !== AnnonceStatut.EN_ATTENTE)
        throw new ConflictException({
          code: 'ANNONCE_DEJA_MODEREE',
          statut: annonce.statut,
          message: MODERATION_MESSAGES.dejaModeree(annonce.statut),
        });

      const valider = decision === 'valider';
      const statut = valider ? AnnonceStatut.ACTIVE : AnnonceStatut.REJETEE;
      await m
        .getRepository(Annonce)
        .update(
          { id },
          valider ? { statut, publieeLe: new Date(), motifRejet: null } : { statut, motifRejet: motif ?? null },
        );

      const [moderateur, vendeur] = await Promise.all([
        m.getRepository(User).findOne({ where: { id: admin.id } }),
        m.getRepository(User).findOne({ where: { id: annonce.vendeurId } }),
      ]);
      await m.getRepository(AdminLog).insert({
        adminId: admin.id,
        adminNom: moderateur ? `${moderateur.prenom} ${moderateur.nom}` : 'Admin',
        action: valider ? AdminAction.ANNONCE_VALIDEE : AdminAction.ANNONCE_REJETEE,
        entite: AdminEntite.ANNONCE,
        entiteId: id,
        details: { titre: annonce.titre, vendeurId: annonce.vendeurId, ...(valider ? {} : { motif }) },
      });
      return { annonce, statut, vendeur };
    });

    // Après l'enregistrement : la décision tient même si l'envoi au vendeur échoue.
    if (r.vendeur)
      await this.notifier
        .notifier({
          annonceId: id,
          titre: r.annonce.titre,
          decision: r.statut === AnnonceStatut.ACTIVE ? 'VALIDEE' : 'REJETEE',
          motif,
          vendeur: { id: r.vendeur.id, prenom: r.vendeur.prenom, telephone: r.vendeur.telephone },
        })
        .catch((e: Error) => this.logger.warn(`Vendeur non prévenu pour l'annonce ${id} : ${e.message}`));

    return {
      id,
      statut: r.statut,
      message: r.statut === AnnonceStatut.ACTIVE ? MODERATION_MESSAGES.validee : MODERATION_MESSAGES.rejetee,
    };
  }
}

function toAdmin(r: Row): AdminAnnonceDto {
  return {
    id: r.id,
    slug: r.slug,
    titre: r.titre,
    description: r.description,
    prix: r.prix,
    negociable: r.negociable,
    etat: r.etat,
    ville: r.ville,
    quartier: r.quartier,
    marque: r.marque,
    anneeAchat: r.annee_achat,
    statut: r.statut,
    motifRejet: r.motif_rejet,
    vues: r.vues,
    createdAt: r.created_at,
    enAttenteDepuis: r.updated_at,
    categorie: { nom: r.categorie_nom, slug: r.categorie_slug },
    vendeur: {
      id: r.vendeur_id,
      prenom: r.vendeur_prenom,
      nom: r.vendeur_nom,
      ville: r.vendeur_ville,
      statut: r.vendeur_statut,
      membreDepuis: r.vendeur_depuis,
    },
    photos: (r.photos ?? []).map((p) => ({
      url: p.url,
      thumb: thumb(p.url),
      large: large(p.url),
      principale: p.principale,
    })),
  };
}

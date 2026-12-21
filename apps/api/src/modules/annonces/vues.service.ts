import { createHmac } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/auth/auth-user';
import { Role } from '../../common/enums';
import { APP_CONFIG, AppConfig } from '../../config/app.config';

/** Une vue par visiteur et par annonce sur cette durée. */
export const VUE_FENETRE_HEURES = 24;
/** Les traces de plus de 24 h sont effacées au plus une fois par heure. */
export const PURGE_MS = 60 * 60 * 1000;

export interface Visiteur {
  /** Identifiant anonyme gardé par le navigateur (UUID) ; absent : IP + navigateur */
  id?: string;
  ip?: string;
  userAgent?: string;
}

/**
 * Compteur de vues (US-19). Une vue est comptée quand une fiche EN LIGNE d'un vendeur actif est ouverte :
 * - jamais pour son vendeur ni pour un admin ;
 * - une seule fois par visiteur et par annonce sur 24 h (table annonce_vues, en une seule requête :
 *   deux ouvertures simultanées ne comptent qu'une fois).
 */
@Injectable()
export class VuesService {
  private readonly logger = new Logger(VuesService.name);
  private dernierePurge = Number.NEGATIVE_INFINITY;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Empreinte du visiteur : HMAC (clé secrète du serveur) de son identifiant anonyme, sinon de l'IP et du
   * navigateur. Rien n'est gardé en clair, et l'empreinte d'une IP ne peut pas être retrouvée par essais.
   */
  empreinte(v: Visiteur): string {
    const source = v.id ? `id:${v.id.toLowerCase()}` : `ip:${v.ip ?? '?'}|${v.userAgent ?? ''}`;
    return createHmac('sha256', this.config.jwt.secret).update(`vue|${source}`).digest('hex');
  }

  /** Compte la vue si elle doit l'être ; renvoie vrai si le compteur a augmenté. */
  async compter(annonceId: string, visiteur: Visiteur, viewer?: AuthUser): Promise<boolean> {
    if (viewer?.role === Role.ADMIN) return false;
    this.purger();
    const rows: unknown[] = await this.db.query(
      `WITH cible AS (
         SELECT a.id FROM annonces a JOIN users u ON u.id = a.vendeur_id
          WHERE a.id = $1 AND a.statut = 'ACTIVE' AND u.statut = 'ACTIF' AND a.vendeur_id IS DISTINCT FROM $3::uuid
       ), vue AS (
         INSERT INTO annonce_vues (annonce_id, visiteur) SELECT id, $2 FROM cible
         ON CONFLICT (annonce_id, visiteur) DO UPDATE SET vu_le = now()
           WHERE annonce_vues.vu_le < now() - make_interval(hours => $4)
         RETURNING annonce_id
       )
       UPDATE annonces SET vues = vues + 1 WHERE id IN (SELECT annonce_id FROM vue) RETURNING vues`,
      [annonceId, this.empreinte(visiteur), viewer?.id ?? null, VUE_FENETRE_HEURES],
    );
    return rows.length > 0;
  }

  /** Total des vues de toutes les annonces (statistiques admin, US-24). */
  async total(): Promise<number> {
    const [{ total }] = await this.db.query(`SELECT COALESCE(sum(vues), 0)::bigint AS total FROM annonces`);
    return Number(total);
  }

  /** Efface les traces qui ne servent plus (plus de 24 h), sans bloquer la requête en cours. */
  private purger() {
    if (this.now() - this.dernierePurge < PURGE_MS) return;
    this.dernierePurge = this.now();
    this.db
      .query(`DELETE FROM annonce_vues WHERE vu_le < now() - make_interval(hours => $1)`, [VUE_FENETRE_HEURES])
      .catch((e: Error) => this.logger.warn(`Purge des vues impossible : ${e.message}`));
  }
}

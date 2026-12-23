import { ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../../common/auth/auth-user';
import { AdminAction, AdminEntite, Role, UserStatut } from '../../common/enums';
import { maskPhone, normalizePhone } from '../../common/phone.util';
import { AdminLog } from '../admin-logs/admin-log.entity';
import { PHOTO_STORAGE, PhotoStorage } from '../uploads/photo-storage';
import { User } from '../users/user.entity';
import { AdminVendeurDto, PageAdminVendeursDto, QueryAdminUsersDto } from './dto/admin-users.dto';

export const VENDEUR_MESSAGES = {
  introuvable: 'Compte introuvable.',
  adminProtege: 'Un compte administrateur ne peut être ni suspendu ni supprimé depuis cet écran.',
  nonVerifie: 'Ce compte n’a pas encore vérifié son numéro : il ne peut pas se connecter ni publier, rien à suspendre.',
  dejaSuspendu: 'Ce compte est déjà suspendu.',
  dejaActif: 'Ce compte est déjà actif.',
  suspendu: 'Compte suspendu : le vendeur ne peut plus se connecter et ses annonces sont retirées du catalogue.',
  reactive: 'Compte réactivé : le vendeur peut se reconnecter et ses annonces en ligne réapparaissent.',
};

interface Row {
  id: string;
  prenom: string;
  nom: string;
  telephone: string;
  ville: string;
  statut: UserStatut;
  created_at: Date;
  total: number;
  actives: number;
  en_attente: number;
}

/**
 * Comptes vendeurs vus par l'admin (US-22) : liste (numéro masqué), suspension / réactivation,
 * suppression définitive. Les comptes administrateurs sont hors d'atteinte. Chaque action est journalisée.
 *
 * Suspendu : le compte ne peut plus se connecter, et un jeton déjà ouvert est refusé dès la requête
 * suivante (JwtAuthGuard relit le compte en base). Ses annonces ne sont PAS modifiées : le catalogue,
 * la fiche, le contact et le partage n'affichent que les annonces des vendeurs actifs ; à la
 * réactivation, elles réapparaissent telles quelles.
 */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list(query: QueryAdminUsersDto): Promise<PageAdminVendeursDto> {
    const { statut, q, page = 1, limit = 50 } = query;
    const where = [`u.role = 'VENDEUR'`];
    const params: unknown[] = [];
    if (statut) where.push(`u.statut = $${params.push(statut)}`);
    if (q) {
      const tel = normalizePhone(q);
      if (tel) where.push(`u.telephone = $${params.push(tel)}`);
      else {
        const i = params.push(`%${q}%`);
        where.push(
          `(immutable_unaccent(u.prenom || ' ' || u.nom) ILIKE immutable_unaccent($${i}) OR immutable_unaccent(u.ville) ILIKE immutable_unaccent($${i}))`,
        );
      }
    }
    const filtre = where.join(' AND ');
    const [rows, [{ total }]] = await Promise.all([
      this.db.query(
        `SELECT u.id, u.prenom, u.nom, u.telephone, u.ville, u.statut, u.created_at,
                count(a.id)::int AS total,
                count(a.id) FILTER (WHERE a.statut = 'ACTIVE')::int AS actives,
                count(a.id) FILTER (WHERE a.statut = 'EN_ATTENTE')::int AS en_attente
           FROM users u LEFT JOIN annonces a ON a.vendeur_id = u.id
          WHERE ${filtre}
          GROUP BY u.id
          ORDER BY u.created_at DESC, u.id DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit],
      ) as Promise<Row[]>,
      this.db.query(`SELECT count(*)::int AS total FROM users u WHERE ${filtre}`, params),
    ]);
    return { items: rows.map(toDto), total, page, limit };
  }

  /** Suspendre (depuis Actif) ou réactiver (depuis Suspendu) un vendeur. */
  async setStatut(admin: AuthUser, id: string, statut: UserStatut.SUSPENDU | UserStatut.ACTIF) {
    return this.db.transaction(async (m) => {
      const u = await this.cible(m, id);
      if (statut === UserStatut.SUSPENDU) {
        if (u.statut === UserStatut.SUSPENDU)
          throw new ConflictException({ code: 'DEJA_SUSPENDU', message: VENDEUR_MESSAGES.dejaSuspendu });
        // Réactiver un compte non vérifié le ferait passer « Actif » sans code SMS : on ne le suspend donc pas.
        if (u.statut === UserStatut.EN_ATTENTE_OTP)
          throw new ConflictException({ code: 'COMPTE_NON_VERIFIE', message: VENDEUR_MESSAGES.nonVerifie });
      } else if (u.statut !== UserStatut.SUSPENDU)
        throw new ConflictException({ code: 'DEJA_ACTIF', message: VENDEUR_MESSAGES.dejaActif });

      await m.getRepository(User).update({ id }, { statut });
      const [{ n }] = await m.query(
        `SELECT count(*)::int AS n FROM annonces WHERE vendeur_id = $1 AND statut = 'ACTIVE'`,
        [id],
      );
      await this.journal(
        m,
        admin,
        statut === UserStatut.SUSPENDU ? AdminAction.VENDEUR_SUSPENDU : AdminAction.VENDEUR_REACTIVE,
        u,
        {
          annoncesEnLigne: n,
        },
      );
      return {
        id,
        statut,
        message: statut === UserStatut.SUSPENDU ? VENDEUR_MESSAGES.suspendu : VENDEUR_MESSAGES.reactive,
      };
    });
  }

  /** Suppression définitive : le compte, ses annonces, leurs photos (base puis stockage). */
  async remove(admin: AuthUser, id: string): Promise<void> {
    const publicIds = await this.db.transaction(async (m) => {
      const u = await this.cible(m, id);
      const photos: Array<{ public_id: string }> = await m.query(
        `SELECT p.public_id FROM photos p JOIN annonces a ON a.id = p.annonce_id WHERE a.vendeur_id = $1`,
        [id],
      );
      const [{ n }] = await m.query('SELECT count(*)::int AS n FROM annonces WHERE vendeur_id = $1', [id]);
      await this.journal(m, admin, AdminAction.VENDEUR_SUPPRIME, u, { annoncesSupprimees: n });
      await m.query('DELETE FROM otp_codes WHERE telephone = $1', [u.telephone]);
      await m.getRepository(User).delete({ id }); // annonces, photos et traces de vues suivent (cascade)
      return photos.map((p) => p.public_id);
    });
    if (publicIds.length)
      await this.storage
        .remove(publicIds)
        .catch((e: Error) =>
          this.logger.warn(`Compte ${id} supprimé, mais pas ses ${publicIds.length} photos : ${e.message}`),
        );
  }

  /** Vendeur ciblé, verrouillé ; jamais un administrateur. */
  private async cible(m: EntityManager, id: string): Promise<User> {
    const u = await m.getRepository(User).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!u) throw new NotFoundException({ code: 'COMPTE_INTROUVABLE', message: VENDEUR_MESSAGES.introuvable });
    if (u.role === Role.ADMIN)
      throw new ForbiddenException({ code: 'ADMIN_PROTEGE', message: VENDEUR_MESSAGES.adminProtege });
    return u;
  }

  private async journal(m: EntityManager, admin: AuthUser, action: AdminAction, u: User, details: object) {
    const a = await m.getRepository(User).findOne({ where: { id: admin.id } });
    await m.getRepository(AdminLog).insert({
      adminId: admin.id,
      adminNom: a ? `${a.prenom} ${a.nom}` : 'Admin',
      action,
      entite: AdminEntite.VENDEUR,
      entiteId: u.id,
      // Identité lisible même après suppression du compte, sans le numéro complet.
      details: { vendeur: `${u.prenom} ${u.nom}`, telephone: maskPhone(u.telephone), ...details },
    });
  }
}

function toDto(r: Row): AdminVendeurDto {
  return {
    id: r.id,
    prenom: r.prenom,
    nom: r.nom,
    telephoneMasque: maskPhone(r.telephone),
    ville: r.ville,
    statut: r.statut,
    inscritLe: r.created_at,
    annonces: { total: r.total, actives: r.actives, enAttente: r.en_attente },
  };
}

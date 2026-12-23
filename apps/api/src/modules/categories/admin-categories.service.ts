import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../../common/auth/auth-user';
import { AdminAction, AdminEntite } from '../../common/enums';
import { AdminLog } from '../admin-logs/admin-log.entity';
import { User } from '../users/user.entity';
import { Category } from './category.entity';
import { AdminCategoryDto, UpdateCategoryDto } from './dto/admin-category.dto';

/** Icône (Lucide) d'une catégorie créée par l'admin. */
export const ICONE_PAR_DEFAUT = 'tag';

export const CATEGORIE_MESSAGES = {
  introuvable: 'Catégorie introuvable.',
  existe: (nom: string) => `La catégorie « ${nom} » existe déjà.`,
};

/** « Consoles de jeux » → « consoles-de-jeux » (format imposé par la base). */
export function slugCategorie(nom: string): string {
  return (
    nom
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/, '') || 'categorie'
  );
}

/**
 * Gestion des catégories par l'admin (US-22). Pas de suppression : une catégorie qui ne doit plus servir
 * est masquée (elle disparaît du catalogue et du formulaire de dépôt ; ses annonces restent en ligne).
 * Le slug ne change pas quand on renomme : les liens déjà partagés (?categorie=…) restent valables.
 * Chaque création / modification est journalisée.
 */
@Injectable()
export class AdminCategoriesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async list(): Promise<AdminCategoryDto[]> {
    return this.db.query(
      `SELECT c.id, c.nom, c.slug, c.icone, c.ordre, c.actif,
              count(a.id)::int AS annonces,
              count(a.id) FILTER (WHERE a.statut = 'ACTIVE')::int AS actives
         FROM categories c LEFT JOIN annonces a ON a.categorie_id = c.id
        GROUP BY c.id
        ORDER BY c.ordre ASC, c.nom ASC`,
    );
  }

  async create(admin: AuthUser, nom: string): Promise<AdminCategoryDto> {
    const id = await this.db.transaction(async (m) => {
      await m.query('LOCK TABLE categories IN SHARE ROW EXCLUSIVE MODE'); // deux créations simultanées
      await this.refuserDoublon(m, nom);
      const [{ max }] = await m.query('SELECT COALESCE(max(ordre), 0)::int AS max FROM categories');
      const slug = await this.slugLibre(m, slugCategorie(nom));
      const c = await m
        .getRepository(Category)
        .save(m.getRepository(Category).create({ nom, slug, icone: ICONE_PAR_DEFAUT, ordre: max + 1, actif: true }));
      await this.journal(m, admin, AdminAction.CATEGORIE_CREEE, c.id, { nom, slug });
      return c.id;
    });
    return (await this.list()).find((c) => c.id === id)!;
  }

  async update(admin: AuthUser, id: string, dto: UpdateCategoryDto): Promise<AdminCategoryDto> {
    await this.db.transaction(async (m) => {
      const c = await m.getRepository(Category).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!c) throw new NotFoundException({ code: 'CATEGORIE_INTROUVABLE', message: CATEGORIE_MESSAGES.introuvable });
      if (dto.nom !== undefined && dto.nom !== c.nom) await this.refuserDoublon(m, dto.nom, id);

      const avant = { nom: c.nom, ordre: c.ordre, actif: c.actif };
      const set: Partial<Category> = {};
      if (dto.nom !== undefined) set.nom = dto.nom;
      if (dto.ordre !== undefined) set.ordre = dto.ordre;
      if (dto.actif !== undefined) set.actif = dto.actif;
      const changes = Object.fromEntries(
        Object.entries(set).filter(([k, v]) => avant[k as keyof typeof avant] !== v),
      ) as Partial<Category>;
      if (!Object.keys(changes).length) return;
      await m.getRepository(Category).update({ id }, changes);
      await this.journal(m, admin, AdminAction.CATEGORIE_MODIFIEE, id, {
        slug: c.slug,
        avant: Object.fromEntries(Object.keys(changes).map((k) => [k, avant[k as keyof typeof avant]])),
        apres: changes,
      });
    });
    return (await this.list()).find((c) => c.id === id)!;
  }

  /** Même nom à la casse et aux accents près (« consoles de jeux » = « Consoles de Jeux ») → 409. */
  private async refuserDoublon(m: EntityManager, nom: string, saufId?: string) {
    const rows: Array<{ id: string; nom: string }> = await m.query('SELECT id, nom FROM categories');
    const cible = slugCategorie(nom);
    const doublon = rows.find((r) => r.id !== saufId && slugCategorie(r.nom) === cible);
    if (doublon)
      throw new ConflictException({ code: 'CATEGORIE_EXISTE', message: CATEGORIE_MESSAGES.existe(doublon.nom) });
  }

  /** Slug libre : « accessoires », sinon « accessoires-2 », « accessoires-3 »… */
  private async slugLibre(m: EntityManager, base: string): Promise<string> {
    const rows: Array<{ slug: string }> = await m.query('SELECT slug FROM categories WHERE slug LIKE $1', [`${base}%`]);
    const pris = new Set(rows.map((r) => r.slug));
    if (!pris.has(base)) return base;
    let n = 2;
    while (pris.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }

  private async journal(m: EntityManager, admin: AuthUser, action: AdminAction, id: string, details: object) {
    const a = await m.getRepository(User).findOne({ where: { id: admin.id } });
    await m.getRepository(AdminLog).insert({
      adminId: admin.id,
      adminNom: a ? `${a.prenom} ${a.nom}` : 'Admin',
      action,
      entite: AdminEntite.CATEGORIE,
      entiteId: id,
      details: details as never, // JSON libre (jsonb)
    });
  }
}

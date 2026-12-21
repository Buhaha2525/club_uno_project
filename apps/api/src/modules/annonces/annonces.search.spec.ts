import { EtatProduit } from '../../common/enums';
import { toCard } from './annonce.mapper';
import { AnnoncesController } from './annonces.controller';

const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;
import { AnnoncesService, ordreCatalogue } from './annonces.service';

const row = {
  id: 'a1',
  slug: 'hp-1',
  titre: 'HP',
  prix: 185000,
  etat: EtatProduit.BON_ETAT,
  ville: 'Dakar',
  photo: 'https://res.cloudinary.com/x/image/upload/f_auto,q_auto/v1/p',
  publieeLe: new Date('2026-12-20T10:00:00Z'),
};

describe('toCard', () => {
  it('carte légère avec vignette 4:3', () => {
    expect(toCard(row)).toEqual({
      id: 'a1',
      slug: 'hp-1',
      titre: 'HP',
      prix: 185000,
      etat: EtatProduit.BON_ETAT,
      ville: 'Dakar',
      thumb: 'https://res.cloudinary.com/x/image/upload/c_fill,g_auto,ar_4:3,w_480/f_auto,q_auto/v1/p',
      publieeLe: row.publieeLe,
    });
    expect(toCard({ ...row, photo: null }).thumb).toBeNull();
  });
});

describe('AnnoncesService.search', () => {
  function setup(total: number) {
    const query = jest.fn(async (sql: string, _params?: unknown[]) =>
      sql.includes('count(*)') ? [{ total }] : sql.includes('set_config') ? [] : [row],
    );
    const db = { query, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn({ query })) };
    return { db, service: new AnnoncesService(db as never, {} as never, {} as never) };
  }

  it('annonces actives de vendeurs actifs, page et limite, « hasMore »', async () => {
    const { db, service } = setup(45);
    const res = await service.search({ page: 2, limit: 20 });
    expect(res).toMatchObject({ page: 2, limit: 20, total: 45, hasMore: true });
    expect(db.query.mock.calls.some(([q]) => q.includes('set_config'))).toBe(false); // sans mot-clé
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toContain(`a.statut = 'ACTIVE' AND u.statut = 'ACTIF'`);
    expect(sql).not.toContain('telephone');
    expect(params).toEqual([20, 20]);
    expect((await setup(40).service.search({ page: 2, limit: 20 })).hasMore).toBe(false);
  });

  it('mot-clé (US-12) : seuil de similarité, chaque mot exact ou approché, exacts d’abord', async () => {
    const { db, service } = setup(1);
    await service.search({ page: 1, limit: 20, categorie: 'ordinateurs-portables', q: 'Elitbook  840 100%_' });
    const [setCfg, cfgParams] = db.query.mock.calls[0];
    expect(setCfg).toContain(`set_config('pg_trgm.strict_word_similarity_threshold', $1, true)`);
    expect(cfgParams).toEqual(['0.4']);
    const [sql, params] = db.query.mock.calls[2];
    expect(sql).toContain('c.slug = $1');
    expect(sql).toContain(
      `(immutable_unaccent(lower(a.titre || ' ' || a.description)) LIKE '%' || immutable_unaccent($2) || '%' OR immutable_unaccent($3) <<% immutable_unaccent(lower(a.titre)))`,
    );
    // « 840 » : trop court pour l'approximation, cherché tel quel
    expect(sql).toContain(
      `AND (immutable_unaccent(lower(a.titre || ' ' || a.description)) LIKE '%' || immutable_unaccent($4) || '%')`,
    );
    expect(sql).toMatch(/ORDER BY \(.+\)::int \+ \(.+\)::int \+ \(.+\)::int DESC, a\.publiee_le DESC/s);
    expect(params).toEqual(['ordinateurs-portables', 'elitbook', 'elitbook', '840', '100\\%\\_', '100%_', 20, 0]);
  });

  it('US-11 : état, fourchette de prix et ville combinés en ET', async () => {
    const { db, service } = setup(1);
    await service.search({ page: 1, limit: 20, etat: 'occasion', prixMin: 50000, prixMax: 150000, ville: 'Dakar' });
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain(`AND a.etat <> 'NEUF' AND a.prix >= $1 AND a.prix <= $2 AND a.ville = $3`);
    expect(params).toEqual([50000, 150000, 'Dakar']);
    await service.search({ page: 1, limit: 20, etat: 'neuf' });
    expect(db.query.mock.calls[2][0]).toContain(`a.etat = 'NEUF'`);
  });

  it('le contrôleur transmet les paramètres', async () => {
    const { service } = setup(1);
    await expect(
      new AnnoncesController(service, CONFIG, {} as never).search({ page: 1, limit: 20 }),
    ).resolves.toMatchObject({
      total: 1,
    });
  });
});

describe('ordreCatalogue (US-13)', () => {
  const recent = 'a.publiee_le DESC NULLS LAST, a.created_at DESC, a.id DESC';
  it('plus récent par défaut, pertinence d’abord avec un mot-clé', () => {
    expect(ordreCatalogue()).toBe(recent);
    expect(ordreCatalogue('recent', 'X')).toBe(`X DESC, ${recent}`);
  });
  it('prix croissant / décroissant, puis la plus récente à prix égal ; la pertinence ne passe pas devant le prix', () => {
    expect(ordreCatalogue('prix_asc', 'X')).toBe(`a.prix ASC, ${recent}`);
    expect(ordreCatalogue('prix_desc')).toBe(`a.prix DESC, ${recent}`);
  });
});

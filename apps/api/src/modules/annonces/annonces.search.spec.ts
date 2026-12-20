import { EtatProduit } from '../../common/enums';
import { toCard } from './annonce.mapper';
import { AnnoncesController } from './annonces.controller';
import { AnnoncesService } from './annonces.service';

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
    const db = {
      query: jest.fn(async (sql: string, _params?: unknown[]) => (sql.includes('count(*)') ? [{ total }] : [row])),
    };
    return { db, service: new AnnoncesService(db as never, {} as never, {} as never) };
  }

  it('annonces actives de vendeurs actifs, page et limite, « hasMore »', async () => {
    const { db, service } = setup(45);
    const res = await service.search({ page: 2, limit: 20 });
    expect(res).toMatchObject({ page: 2, limit: 20, total: 45, hasMore: true });
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toContain(`a.statut = 'ACTIVE' AND u.statut = 'ACTIF'`);
    expect(sql).not.toContain('telephone');
    expect(params).toEqual([20, 20]);
    expect((await setup(40).service.search({ page: 2, limit: 20 })).hasMore).toBe(false);
  });

  it('filtre catégorie et mot-clé (les jokers % et _ tapés sont pris à la lettre)', async () => {
    const { db, service } = setup(1);
    await service.search({ page: 1, limit: 20, categorie: 'ordinateurs-portables', q: 'Écran 100%_' });
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('c.slug = $1');
    expect(sql).toContain('LIKE immutable_unaccent($2)');
    expect(params).toEqual(['ordinateurs-portables', '%écran 100\\%\\_%']);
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
    await expect(new AnnoncesController(service).search({ page: 1, limit: 20 })).resolves.toMatchObject({ total: 1 });
  });
});

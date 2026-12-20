import { respond } from '../test-utils';
import { etatLabel, fetchCatalogue, ilYa, prixFcfa } from './catalogue';

describe('catalogue', () => {
  it('formate le prix et l’état', () => {
    expect(prixFcfa(185000)).toBe('185 000 FCFA');
    expect(prixFcfa(1500000)).toBe('1 500 000 FCFA');
    expect(prixFcfa(900)).toBe('900 FCFA');
    expect(etatLabel('TRES_BON_ETAT')).toBe('Très bon état');
  });

  it('dit depuis quand l’annonce est en ligne', () => {
    const now = new Date('2026-12-20T15:00:00Z');
    const avant = (s: number) => new Date(now.getTime() - s * 1000).toISOString();
    expect(ilYa(avant(20), now)).toBe('à l’instant');
    expect(ilYa(avant(5 * 60), now)).toBe('il y a 5 min');
    expect(ilYa(avant(2 * 3600), now)).toBe('il y a 2 h');
    expect(ilYa(avant(30 * 3600), now)).toBe('hier');
    expect(ilYa(avant(3 * 86400), now)).toBe('il y a 3 j');
    expect(ilYa('2026-10-01T10:00:00Z', now)).toBe('le 1 oct.');
    expect(ilYa('2025-10-01T10:00:00Z', now)).toBe('le 1 oct. 2025');
    expect(ilYa(avant(-60), now)).toBe('à l’instant'); // horloge du téléphone en avance
  });

  it('appelle GET /annonces avec la page, 20 par page, catégorie et mot-clé', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, { items: [] }));
    await fetchCatalogue({});
    await fetchCatalogue({ page: 2, categorie: 'ordinateurs-portables', q: 'hp 840' });
    expect(String(f.mock.calls[0][0])).toMatch(/\/annonces\?page=1&limit=20$/);
    expect(String(f.mock.calls[1][0])).toMatch(
      /\/annonces\?page=2&limit=20&categorie=ordinateurs-portables&q=hp\+840$/,
    );
    vi.restoreAllMocks();
  });
});

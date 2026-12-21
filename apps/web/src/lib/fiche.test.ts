import { dateLongue, membreDepuis } from './format';
import { idFromRef, partageUrl } from './fiche';
import { ficheUrl } from './catalogue';

const ID = '3f9a2c10-1d2a-4b6f-9c0d-123456789abc';

describe('adresse de la fiche', () => {
  it('/annonce/<slug>-<id> et retour à l’identifiant', () => {
    expect(ficheUrl({ slug: 'hp-elitebook-840-g6-3f9a2c', id: ID })).toBe(`/annonce/hp-elitebook-840-g6-3f9a2c-${ID}`);
    expect(idFromRef(`hp-elitebook-840-g6-3f9a2c-${ID}`)).toBe(ID);
    expect(idFromRef(`slug-modifie-${ID.toUpperCase()}`)).toBe(ID);
    expect(idFromRef(ID)).toBe(ID);
    expect(idFromRef('hp-elitebook-840-g6')).toBeNull();
    expect(idFromRef(`${ID}-suite`)).toBeNull();
  });

  it('lien de partage avec aperçu (US-16)', () => {
    expect(partageUrl(ID)).toBe(`http://localhost:3000/partage/annonce/${ID}`);
  });

  it('dates en français', () => {
    expect(dateLongue('2026-12-20T10:00:00Z')).toBe('20 décembre 2026');
    expect(membreDepuis('2025-03-15T10:00:00Z')).toBe('Membre depuis mars 2025');
  });
});

describe('identifiant anonyme du visiteur (US-19)', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('tiré une fois puis gardé dans le navigateur ; une valeur abîmée est remplacée', async () => {
    const { visiteurId, VISITEUR_KEY } = await import('./fiche');
    localStorage.clear();
    const id = visiteurId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(visiteurId()).toBe(id);
    expect(localStorage.getItem(VISITEUR_KEY)).toBe(id);
    localStorage.setItem(VISITEUR_KEY, 'abime');
    expect(visiteurId()).not.toBe('abime');
  });

  it('sans stockage possible : le même identifiant pour toute la page', async () => {
    const { visiteurId } = await import('./fiche');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    const id = visiteurId();
    expect(visiteurId()).toBe(id);
  });
});

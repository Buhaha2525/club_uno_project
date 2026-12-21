import { compter, filtrer, ficheVendeur, modifiable, MonAnnonce, ongletDepuis, vuesLabel } from './vendeur';

const a = (statut: MonAnnonce['statut'], id: string = statut): MonAnnonce => ({
  id,
  slug: `s-${id}`,
  titre: id,
  prix: 1000,
  statut,
  motifRejet: statut === 'REJETEE' ? 'Photos floues' : null,
  vues: 0,
  createdAt: '2026-12-01T10:00:00Z',
  photo: null,
  nbPhotos: 1,
});
const LISTE = [a('EN_ATTENTE'), a('ACTIVE', 'a1'), a('ACTIVE', 'a2'), a('VENDUE'), a('ARCHIVEE'), a('REJETEE')];

describe('espace vendeur (US-17)', () => {
  it('compte les annonces par onglet', () => {
    expect(compter(LISTE)).toEqual({ toutes: 6, attente: 1, actives: 2, vendues: 1, archivees: 1, rejetees: 1 });
    expect(compter([])).toEqual({ toutes: 0, attente: 0, actives: 0, vendues: 0, archivees: 0, rejetees: 0 });
  });

  it('filtre par onglet, « Toutes » garde tout dans le même ordre', () => {
    expect(filtrer(LISTE, 'actives').map((x) => x.id)).toEqual(['a1', 'a2']);
    expect(filtrer(LISTE, 'toutes')).toBe(LISTE);
  });

  it('lit l’onglet dans l’adresse, « Toutes » par défaut', () => {
    expect(ongletDepuis('rejetees').statut).toBe('REJETEE');
    expect(ongletDepuis('n-importe').id).toBe('toutes');
    expect(ongletDepuis(null).id).toBe('toutes');
  });

  it('vues, fiche, annonce modifiable', () => {
    expect(vuesLabel(0)).toBe('0 vue');
    expect(vuesLabel(1)).toBe('1 vue');
    expect(vuesLabel(1250)).toBe('1 250 vues');
    expect(ficheVendeur({ id: 'x1', slug: 'hp' })).toBe('/annonce/hp-x1');
    expect(modifiable({ statut: 'VENDUE' })).toBe(false);
    expect(modifiable({ statut: 'REJETEE' })).toBe(true);
  });
});

describe('cycle de vie (US-18)', () => {
  it('actions possibles : même diagramme que l’API', async () => {
    const { actionsPossibles } = await import('./vendeur');
    expect(actionsPossibles('ACTIVE')).toEqual(['vendue', 'archiver']);
    expect(actionsPossibles('VENDUE')).toEqual(['archiver']);
    expect(actionsPossibles('ARCHIVEE')).toEqual(['reactiver']);
    expect(actionsPossibles('EN_ATTENTE')).toEqual([]);
    expect(actionsPossibles('REJETEE')).toEqual([]);
  });
});

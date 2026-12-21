import { AdminAnnonce, motifTexte, suivante } from './admin';

describe('back-office (US-20)', () => {
  it('motif envoyé au vendeur', () => {
    expect(motifTexte(null, 'x')).toBeNull();
    expect(motifTexte('Doublon', '')).toBe('Doublon');
    expect(motifTexte('Photos floues ou absentes', '  la photo   principale est floue ')).toBe(
      'Photos floues ou absentes : la photo principale est floue',
    );
    expect(motifTexte('Autre', '')).toBeNull(); // « Autre » exige une précision
    expect(motifTexte('Autre', 'ok')).toBeNull();
    expect(motifTexte('Autre', 'Vendeur injoignable')).toBe('Vendeur injoignable');
  });

  it('annonce suivante après une action : la suivante, sinon la précédente, sinon aucune', () => {
    const f = ['a', 'b', 'c'].map((id) => ({ id }) as AdminAnnonce);
    expect(suivante(f, 'a')?.id).toBe('b');
    expect(suivante(f, 'c')?.id).toBe('b');
    expect(suivante([f[0]], 'a')).toBeNull();
    expect(suivante(f, 'z')).toBeNull();
  });
});

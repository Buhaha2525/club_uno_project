import { DraftPhoto } from './draft';
import { ensurePrincipale, movePhoto, principaleIndex, removePhoto, setPrincipale } from './photos';

const ph = (id: string, principale?: boolean): DraftPhoto => ({
  id,
  name: `${id}.webp`,
  type: 'image/webp',
  size: 1,
  blob: new Blob(),
  principale,
});
const ids = (l: DraftPhoto[]) => l.map((p) => `${p.id}${p.principale ? '*' : ''}`).join(',');

describe('photo principale et ordre', () => {
  it('par défaut, la première photo ajoutée est la principale ; une seule à la fois', () => {
    expect(ids(ensurePrincipale([ph('a'), ph('b')]))).toBe('a*,b');
    expect(ids(ensurePrincipale([ph('a'), ph('b', true), ph('c', true)]))).toBe('a,b*,c');
    const ok = [ph('a'), ph('b', true)];
    expect(ensurePrincipale(ok)).toBe(ok);
    expect(ensurePrincipale([])).toEqual([]);
  });

  it('choisir la 3e photo comme principale ne change pas l’ordre', () => {
    const l = setPrincipale(ensurePrincipale([ph('a'), ph('b'), ph('c'), ph('d')]), 'c');
    expect(ids(l)).toBe('a,b,c*,d');
    expect(principaleIndex(l)).toBe(2);
  });

  it('supprimer la principale : la première photo restante devient principale', () => {
    const l = [ph('a'), ph('b'), ph('c', true), ph('d')];
    expect(ids(removePhoto(l, 'c'))).toBe('a*,b,d');
    expect(ids(removePhoto(l, 'a'))).toBe('b,c*,d');
    expect(removePhoto([ph('a', true)], 'a')).toEqual([]);
  });

  it('déplacer une photo garde la principale', () => {
    const l = [ph('a', true), ph('b'), ph('c')];
    expect(ids(movePhoto(l, 0, 2))).toBe('b,c,a*');
    expect(ids(movePhoto(l, 2, 0))).toBe('c,a*,b');
    expect(ids(movePhoto(l, 1, 99))).toBe('a*,c,b');
    expect(movePhoto(l, 1, 1)).toBe(l);
    expect(movePhoto(l, 0, -1)).toBe(l);
  });
});

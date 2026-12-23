import { AdminCategorie, deplacer } from './admin';

const c = (id: string, ordre: number) => ({ id, ordre }) as AdminCategorie;

describe('réordonner les catégories (US-22)', () => {
  it('échange avec la voisine et ne renvoie que les ordres qui changent', () => {
    const l = [c('a', 1), c('b', 2), c('c', 3)];
    expect(deplacer(l, 'b', -1)).toEqual([
      { id: 'b', ordre: 1 },
      { id: 'a', ordre: 2 },
    ]);
    expect(deplacer(l, 'b', 1)).toEqual([
      { id: 'c', ordre: 2 },
      { id: 'b', ordre: 3 },
    ]);
  });

  it('renumérote 1, 2, 3… quand les ordres avaient des trous ou des doublons', () => {
    expect(deplacer([c('a', 1), c('b', 5), c('c', 5)], 'c', -1)).toEqual([
      { id: 'c', ordre: 2 },
      { id: 'b', ordre: 3 },
    ]);
  });

  it('bords et inconnue : rien à faire', () => {
    const l = [c('a', 1), c('b', 2)];
    expect(deplacer(l, 'a', -1)).toEqual([]);
    expect(deplacer(l, 'b', 1)).toEqual([]);
    expect(deplacer(l, 'z', 1)).toEqual([]);
  });
});

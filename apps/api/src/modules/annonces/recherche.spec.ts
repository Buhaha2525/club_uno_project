import { conditionsRecherche, echapperLike, motsRecherche } from './recherche';

describe('recherche (US-12)', () => {
  it('découpe en mots, minuscules, sans doublon, 6 au plus', () => {
    expect(motsRecherche('  IPHONE   12 iphone ')).toEqual(['iphone', '12']);
    expect(motsRecherche('a b c d e f g h')).toHaveLength(6);
    expect(motsRecherche('   ')).toEqual([]);
  });

  it('les jokers tapés sont pris à la lettre', () => {
    expect(echapperLike('100%_x')).toBe('100\\%\\_x');
    expect(echapperLike('a\\b')).toBe('a\\\\b');
  });

  it('mots courts : exact seulement ; numérotation des paramètres à partir de « premier »', () => {
    const r = conditionsRecherche('hp', 3);
    expect(r.params).toEqual(['hp']);
    expect(r.where).toEqual([
      `(immutable_unaccent(lower(a.titre || ' ' || a.description)) LIKE '%' || immutable_unaccent($3) || '%')`,
    ]);
    expect(conditionsRecherche('', 1)).toEqual({ where: [], exact: '0', params: [] });
  });
});

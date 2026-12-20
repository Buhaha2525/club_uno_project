import {
  activeChips,
  countFilters,
  EMPTY_FILTERS,
  filtersToParams,
  parseFilters,
  prixInvalide,
  prixLabel,
} from './filters';

const parse = (qs: string) => parseFilters(new URLSearchParams(qs));

describe('filtres dans l’adresse', () => {
  it('lit et réécrit les filtres dans un ordre stable (lien partageable)', () => {
    const f = parse(
      'ville=Dakar&prixMax=150000&etat=occasion&prixMin=50000&categorie=telephones-et-tablettes&q=iphone',
    );
    expect(f).toEqual({
      categorie: 'telephones-et-tablettes',
      etat: 'occasion',
      prixMin: '50000',
      prixMax: '150000',
      ville: 'Dakar',
      q: 'iphone',
      sort: 'recent',
    });
    expect(filtersToParams(f).toString()).toBe(
      'categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&prixMax=150000&ville=Dakar&q=iphone',
    );
    expect(filtersToParams(EMPTY_FILTERS).toString()).toBe('');
    // tri (US-13) : absent de l'adresse quand c'est « plus récent »
    expect(parse('sort=prix_asc&ville=Dakar').sort).toBe('prix_asc');
    expect(filtersToParams(parse('sort=prix_desc&q=hp')).toString()).toBe('q=hp&sort=prix_desc');
    expect(filtersToParams(parse('sort=recent')).toString()).toBe('');
    expect(parse('sort=prix').sort).toBe('recent');
  });

  it('ignore les valeurs inconnues d’un lien modifié à la main', () => {
    expect(parse('etat=reconditionne&ville=Paris&categorie=../x&prixMin=abc&prixMax=999999999999')).toEqual(
      EMPTY_FILTERS,
    );
    expect(parse('etat=NEUF&prixMin=0050000&ville=Thi%C3%A8s')).toMatchObject({
      etat: 'neuf',
      prixMin: '50000',
      ville: 'Thiès',
    });
  });

  it('compte les filtres, vérifie la fourchette et l’affiche', () => {
    expect(countFilters({ ...EMPTY_FILTERS, q: 'hp' })).toBe(0);
    expect(
      countFilters({ ...EMPTY_FILTERS, categorie: 'x', etat: 'neuf', prixMin: '1', prixMax: '2', ville: 'Dakar' }),
    ).toBe(4);
    expect(prixInvalide({ prixMin: '150000', prixMax: '50000' })).toBe(true);
    expect(prixInvalide({ prixMin: '50000', prixMax: '50000' })).toBe(false);
    expect(prixInvalide({ prixMin: '', prixMax: '5' })).toBe(false);
    expect(prixLabel({ prixMin: '50000', prixMax: '150000' })).toBe('50 000 – 150 000 FCFA');
    expect(prixLabel({ prixMin: '50000', prixMax: '' })).toBe('À partir de 50 000 FCFA');
    expect(prixLabel({ prixMin: '', prixMax: '150000' })).toBe('Jusqu’à 150 000 FCFA');
    expect(prixLabel({ prixMin: '', prixMax: '' })).toBe('');
  });

  it('chips des filtres actifs, chacune sait quoi effacer', () => {
    const chips = activeChips(
      parse('categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&ville=Dakar&q=iphone'),
      (s) => (s === 'telephones-et-tablettes' ? 'Téléphones et tablettes' : undefined),
    );
    expect(chips.map((c) => c.label)).toEqual([
      '« iphone »',
      'Téléphones et tablettes',
      'Occasion',
      'À partir de 50 000 FCFA',
      'Dakar',
    ]);
    expect(chips.find((c) => c.key === 'prix')!.clear).toEqual({ prixMin: '', prixMax: '' });
    expect(activeChips(parse('categorie=inconnue&etat=neuf'), () => undefined).map((c) => c.label)).toEqual([
      'inconnue',
      'Neuf',
    ]);
  });
});

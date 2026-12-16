/** Les 9 catégories de la V1, dans l'ordre du cahier des charges. Source unique du seed. */
export interface CategorySeed {
  nom: string;
  slug: string;
  icone: string;
}

export const CATEGORIES_V1: readonly CategorySeed[] = [
  { nom: 'Ordinateurs portables', slug: 'ordinateurs-portables', icone: 'laptop' },
  { nom: 'Ordinateurs de bureau', slug: 'ordinateurs-de-bureau', icone: 'monitor' },
  { nom: 'Imprimantes et périphériques', slug: 'imprimantes-et-peripheriques', icone: 'printer' },
  { nom: 'Téléphones et tablettes', slug: 'telephones-et-tablettes', icone: 'smartphone' },
  { nom: 'Composants et pièces détachées', slug: 'composants-et-pieces-detachees', icone: 'cpu' },
  { nom: 'Accessoires (souris, clavier, câbles, sacs…)', slug: 'accessoires', icone: 'mouse' },
  { nom: 'Réseaux et serveurs', slug: 'reseaux-et-serveurs', icone: 'server' },
  { nom: 'Logiciels et licences', slug: 'logiciels-et-licences', icone: 'key-round' },
  { nom: 'Autre', slug: 'autre', icone: 'package' },
];

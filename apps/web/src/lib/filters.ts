/**
 * Filtres du catalogue (US-11), gardés dans l'adresse : /?categorie=…&etat=occasion&prixMin=…&ville=Dakar
 * Une adresse partagée par WhatsApp redonne exactement les mêmes résultats.
 */
import { VILLES } from './villes';

export type EtatFiltre = '' | 'neuf' | 'occasion';

/** Tris du catalogue (US-13) ; « recent » est le tri par défaut, absent de l'adresse. */
export type Tri = 'recent' | 'prix_asc' | 'prix_desc';
export const TRIS: { value: Tri; label: string }[] = [
  { value: 'recent', label: 'Plus récent' },
  { value: 'prix_asc', label: 'Prix croissant' },
  { value: 'prix_desc', label: 'Prix décroissant' },
];

export interface Filters {
  categorie: string;
  etat: EtatFiltre;
  prixMin: string;
  prixMax: string;
  ville: string;
  q: string;
  sort: Tri;
}

export const EMPTY_FILTERS: Filters = {
  categorie: '',
  etat: '',
  prixMin: '',
  prixMax: '',
  ville: '',
  q: '',
  sort: 'recent',
};
const KEYS = Object.keys(EMPTY_FILTERS) as (keyof Filters)[];

export const ETATS_FILTRE: { value: EtatFiltre; label: string }[] = [
  { value: '', label: 'Tous' },
  { value: 'neuf', label: 'Neuf' },
  { value: 'occasion', label: 'Occasion' },
];

const PRIX_MAX = 100_000_000;
const prixValide = (v: string | null) => {
  const d = (v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return d && Number(d) <= PRIX_MAX ? d : '';
};

/** Lit les filtres de l'adresse ; une valeur inconnue (lien modifié à la main) est ignorée. */
export function parseFilters(params: URLSearchParams): Filters {
  const etat = (params.get('etat') ?? '').toLowerCase();
  const ville = params.get('ville') ?? '';
  const categorie = params.get('categorie') ?? '';
  return {
    categorie: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(categorie) ? categorie : '',
    etat: etat === 'neuf' || etat === 'occasion' ? etat : '',
    prixMin: prixValide(params.get('prixMin')),
    prixMax: prixValide(params.get('prixMax')),
    ville: (VILLES as readonly string[]).includes(ville) ? ville : '',
    q: (params.get('q') ?? '').trim().slice(0, 100),
    sort: TRIS.some((t) => t.value === params.get('sort')) ? (params.get('sort') as Tri) : 'recent',
  };
}

/** Filtres → paramètres, dans un ordre stable et sans les filtres vides. */
export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  for (const k of KEYS) if (f[k] && !(k === 'sort' && f[k] === 'recent')) p.set(k, f[k]);
  return p;
}

/** Nombre de filtres actifs dans le panneau (le mot-clé est à part, dans la barre de recherche). */
export const countFilters = (f: Filters) =>
  [f.categorie, f.etat, f.prixMin || f.prixMax, f.ville].filter(Boolean).length;

export const prixInvalide = (f: Pick<Filters, 'prixMin' | 'prixMax'>) =>
  Boolean(f.prixMin && f.prixMax && Number(f.prixMax) < Number(f.prixMin));

const fcfa = (v: string) => `${v.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

export function prixLabel({ prixMin, prixMax }: Pick<Filters, 'prixMin' | 'prixMax'>): string {
  if (prixMin && prixMax) return `${fcfa(prixMin).replace(' FCFA', '')} – ${fcfa(prixMax)}`;
  if (prixMin) return `À partir de ${fcfa(prixMin)}`;
  if (prixMax) return `Jusqu’à ${fcfa(prixMax)}`;
  return '';
}

export interface Chip {
  key: string;
  label: string;
  /** Les filtres à vider quand on retire cette chip */
  clear: Partial<Filters>;
}

/** Filtres actifs, en « chips » supprimables au-dessus de la grille. */
export function activeChips(f: Filters, nomCategorie: (slug: string) => string | undefined): Chip[] {
  const chips: Chip[] = [];
  if (f.q) chips.push({ key: 'q', label: `« ${f.q} »`, clear: { q: '' } });
  if (f.categorie)
    chips.push({ key: 'categorie', label: nomCategorie(f.categorie) ?? f.categorie, clear: { categorie: '' } });
  if (f.etat) chips.push({ key: 'etat', label: f.etat === 'neuf' ? 'Neuf' : 'Occasion', clear: { etat: '' } });
  if (f.prixMin || f.prixMax) chips.push({ key: 'prix', label: prixLabel(f), clear: { prixMin: '', prixMax: '' } });
  if (f.ville) chips.push({ key: 'ville', label: f.ville, clear: { ville: '' } });
  return chips;
}

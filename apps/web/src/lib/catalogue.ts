/** Catalogue public (US-10) : GET /annonces. */
import { api } from '../api/client';
import { Etat, ETATS } from './annonce';

export { ilYa, prixFcfa } from './format';
import { EMPTY_FILTERS, Filters, filtersToParams } from './filters';

export interface AnnonceCard {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  etat: Etat;
  ville: string;
  /** Vignette 4:3 (Cloudinary : WEBP/AVIF automatique) */
  thumb: string | null;
  publieeLe: string;
}

export interface PageAnnonces {
  items: AnnonceCard[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface CatalogueQuery extends Partial<Filters> {
  page?: number;
  /** 1 pour ne compter que les résultats (panneau des filtres) */
  limit?: number;
}

export const PAGE_SIZE = 20;

/** La première page sans filtre a exactement l'adresse préchargée par index.html (US-10). */
export function fetchCatalogue({ page = 1, limit = PAGE_SIZE, ...filters }: CatalogueQuery): Promise<PageAnnonces> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  for (const [k, v] of filtersToParams({ ...EMPTY_FILTERS, ...filters })) params.set(k, v);
  return api<PageAnnonces>(`/annonces?${params}`);
}

export const etatLabel = (etat: Etat) => ETATS.find((e) => e.value === etat)?.label ?? etat;

/** Adresse de la fiche : /annonce/<slug>-<id> (lisible et unique, US-14) */
export const ficheUrl = (a: { slug: string; id: string }) => `/annonce/${a.slug}-${a.id}`;

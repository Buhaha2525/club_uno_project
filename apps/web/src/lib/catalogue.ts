/** Catalogue public (US-10) : GET /annonces. */
import { api } from '../api/client';
import { Etat, ETATS } from './annonce';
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

/** « 185 000 FCFA » */
export const prixFcfa = (prix: number) => `${String(Math.round(prix)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

export const etatLabel = (etat: Etat) => ETATS.find((e) => e.value === etat)?.label ?? etat;

/** « à l'instant », « il y a 5 min », « il y a 2 h », « hier », « il y a 3 j », puis la date. */
export function ilYa(date: string | Date, now: Date = new Date()): string {
  const d = new Date(date);
  const s = Math.max(0, (now.getTime() - d.getTime()) / 1000);
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 2 * 86_400) return 'hier';
  if (s < 30 * 86_400) return `il y a ${Math.floor(s / 86_400)} j`;
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })}`;
}

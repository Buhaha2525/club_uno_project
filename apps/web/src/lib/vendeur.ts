/**
 * Espace vendeur (US-17) : mes annonces, leur statut, les onglets et leurs compteurs.
 */
import { api } from '../api/client';
import { ficheUrl } from './catalogue';

export type Statut = 'EN_ATTENTE' | 'ACTIVE' | 'VENDUE' | 'ARCHIVEE' | 'REJETEE';

export interface MonAnnonce {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  statut: Statut;
  motifRejet: string | null;
  vues: number;
  createdAt: string;
  photo: string | null;
  /** Vignette 4:3 de la photo principale (US-08) */
  thumb?: string | null;
  nbPhotos: number;
}

/** Badge : En attente orange, Active vert, Vendue gris, Archivée contour, Rejetée rouge. */
export const STATUTS: Record<Statut, { label: string; className: string }> = {
  EN_ATTENTE: { label: 'En attente', className: 'st-attente' },
  ACTIVE: { label: 'Active', className: 'st-active' },
  VENDUE: { label: 'Vendue', className: 'st-vendue' },
  ARCHIVEE: { label: 'Archivée', className: 'st-archivee' },
  REJETEE: { label: 'Rejetée', className: 'st-rejetee' },
};

export const ONGLETS = [
  { id: 'toutes', label: 'Toutes', statut: null },
  { id: 'attente', label: 'En attente', statut: 'EN_ATTENTE' },
  { id: 'actives', label: 'Actives', statut: 'ACTIVE' },
  { id: 'vendues', label: 'Vendues', statut: 'VENDUE' },
  { id: 'archivees', label: 'Archivées', statut: 'ARCHIVEE' },
  { id: 'rejetees', label: 'Rejetées', statut: 'REJETEE' },
] as const satisfies ReadonlyArray<{ id: string; label: string; statut: Statut | null }>;

export type OngletId = (typeof ONGLETS)[number]['id'];

/** Onglet lu dans l'adresse (`?onglet=attente`) ; inconnu ou absent → « Toutes ». */
export const ongletDepuis = (v: string | null) => ONGLETS.find((o) => o.id === v) ?? ONGLETS[0];

export function compter(annonces: MonAnnonce[]): Record<OngletId, number> {
  const n = Object.fromEntries(ONGLETS.map((o) => [o.id, 0])) as Record<OngletId, number>;
  for (const a of annonces) {
    n.toutes++;
    const o = ONGLETS.find((x) => x.statut === a.statut);
    if (o) n[o.id]++;
  }
  return n;
}

export const filtrer = (annonces: MonAnnonce[], onglet: OngletId) => {
  const statut = ONGLETS.find((o) => o.id === onglet)?.statut;
  return statut ? annonces.filter((a) => a.statut === statut) : annonces;
};

export const vuesLabel = (n: number) => `${n.toLocaleString('fr-FR').replace(/\u202f/g, ' ')} vue${n > 1 ? 's' : ''}`;

/** Une annonce vendue ne se modifie plus (l'API répond 409). */
export const modifiable = (a: Pick<MonAnnonce, 'statut'>) => a.statut !== 'VENDUE';

/** Fiche publique ; si l'annonce n'est pas en ligne, son vendeur la voit en aperçu (US-14). */
export const ficheVendeur = (a: Pick<MonAnnonce, 'id' | 'slug'>) => ficheUrl(a);

export const fetchMesAnnonces = () => api<MonAnnonce[]>('/vendeur/annonces');

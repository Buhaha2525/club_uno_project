/**
 * Back-office (US-20) : file de modération, validation, rejet avec motif, compteurs.
 */
import { api } from '../api/client';
import { Statut } from './vendeur';

export interface AdminAnnonce {
  id: string;
  slug: string;
  titre: string;
  description: string;
  prix: number;
  negociable: boolean;
  etat: string;
  ville: string;
  quartier: string;
  marque: string | null;
  anneeAchat: number | null;
  statut: Statut;
  motifRejet: string | null;
  vues: number;
  createdAt: string;
  enAttenteDepuis: string;
  categorie: { nom: string; slug: string };
  vendeur: { id: string; prenom: string; nom: string; ville: string; statut: string; membreDepuis: string };
  photos: Array<{ url: string; thumb: string; large: string; principale: boolean }>;
}

export interface PageAdmin {
  items: AdminAnnonce[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminStats {
  vendeurs: { total: number; actifs: number; enAttenteVerification: number; suspendus: number };
  annonces: {
    enAttente: number;
    actives: number;
    vendues: number;
    archivees: number;
    rejetees: number;
    vuesTotal: number;
  };
}

export const fetchFile = (statut: Statut = 'EN_ATTENTE', limit = 50) =>
  api<PageAdmin>(`/admin/annonces?statut=${statut}&limit=${limit}`);
export const fetchStats = () => api<AdminStats>('/admin/stats');

type Resultat = { id: string; statut: Statut; message: string };
export const validerAnnonce = (id: string) => api<Resultat>(`/admin/annonces/${id}/valider`, { method: 'POST' });
export const rejeterAnnonce = (id: string, motif: string) =>
  api<Resultat>(`/admin/annonces/${id}/rejeter`, { method: 'POST', json: { motif } });

/** Motifs de rejet proposés (CDC Épic 10) ; « Autre » demande une précision. */
export const MOTIFS = [
  'Photos floues ou absentes',
  'Prix incohérent',
  'Produit interdit ou contrefait',
  'Description insuffisante',
  'Doublon',
  'Autre',
] as const;
export type Motif = (typeof MOTIFS)[number];
export const MOTIF_MAX = 500;

/** Texte envoyé au vendeur : « Motif : précision », ou la précision seule pour « Autre ». */
export function motifTexte(motif: Motif | null, precision: string): string | null {
  const p = precision.trim().replace(/\s+/g, ' ');
  if (!motif) return null;
  if (motif === 'Autre') return p.length >= 3 ? p : null;
  return p ? `${motif} : ${p}` : motif;
}

export const ETATS_LABEL: Record<string, string> = {
  NEUF: 'Neuf',
  TRES_BON_ETAT: 'Très bon état',
  BON_ETAT: 'Bon état',
  FONCTIONNEL: 'Fonctionnel',
  POUR_PIECES: 'Pour pièces',
};

/** Annonce à montrer après une action : la suivante dans la file, sinon la précédente, sinon aucune. */
export function suivante(file: AdminAnnonce[], id: string): AdminAnnonce | null {
  const i = file.findIndex((a) => a.id === id);
  if (i === -1) return null;
  return file[i + 1] ?? file[i - 1] ?? null;
}

/* ---------- Catégories (US-22) ---------- */

export interface AdminCategorie {
  id: string;
  nom: string;
  slug: string;
  icone: string;
  ordre: number;
  actif: boolean;
  annonces: number;
  actives: number;
}

export const fetchCategoriesAdmin = () => api<AdminCategorie[]>('/admin/categories');
export const creerCategorie = (nom: string) =>
  api<AdminCategorie>('/admin/categories', { method: 'POST', json: { nom } });
export const modifierCategorie = (id: string, changes: Partial<Pick<AdminCategorie, 'nom' | 'ordre' | 'actif'>>) =>
  api<AdminCategorie>(`/admin/categories/${id}`, { method: 'PATCH', json: changes });

/**
 * Déplace une catégorie d'un cran et renvoie les changements d'ordre à enregistrer : les catégories sont
 * renumérotées 1, 2, 3… dans le nouvel ordre ; seules celles dont l'ordre change sont renvoyées.
 */
export function deplacer(liste: AdminCategorie[], id: string, sens: -1 | 1): Array<{ id: string; ordre: number }> {
  const l = [...liste];
  const i = l.findIndex((c) => c.id === id);
  const j = i + sens;
  if (i === -1 || j < 0 || j >= l.length) return [];
  [l[i], l[j]] = [l[j], l[i]];
  return l.map((c, k) => ({ id: c.id, ordre: k + 1 })).filter((x, k) => l[k].ordre !== x.ordre);
}

/* ---------- Vendeurs (US-22) ---------- */

export type StatutCompte = 'EN_ATTENTE_OTP' | 'ACTIF' | 'SUSPENDU';

export interface AdminVendeur {
  id: string;
  prenom: string;
  nom: string;
  telephoneMasque: string;
  ville: string;
  statut: StatutCompte;
  inscritLe: string;
  annonces: { total: number; actives: number; enAttente: number };
}

export const STATUTS_COMPTE: Record<StatutCompte, { label: string; className: string }> = {
  ACTIF: { label: 'Actif', className: 'st-active' },
  SUSPENDU: { label: 'Suspendu', className: 'st-rejetee' },
  EN_ATTENTE_OTP: { label: 'Non vérifié', className: 'st-archivee' },
};

export function fetchVendeurs(filtre: { q?: string; statut?: StatutCompte | '' } = {}) {
  const p = new URLSearchParams({ limit: '100' });
  if (filtre.q?.trim()) p.set('q', filtre.q.trim());
  if (filtre.statut) p.set('statut', filtre.statut);
  return api<{ items: AdminVendeur[]; total: number }>(`/admin/users?${p}`);
}
export const changerStatutVendeur = (id: string, statut: 'SUSPENDU' | 'ACTIF') =>
  api<{ id: string; statut: StatutCompte; message: string }>(`/admin/users/${id}/statut`, {
    method: 'PATCH',
    json: { statut },
  });
export const supprimerVendeur = (id: string) => api<void>(`/admin/users/${id}`, { method: 'DELETE' });

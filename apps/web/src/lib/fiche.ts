/** Fiche produit (US-14) : GET /annonces/:id. */
import { api, API_BASE } from '../api/client';
import { Etat } from './annonce';

export interface AnnoncePublique {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  negociable: boolean;
  etat: Etat;
  categorie: { nom: string; slug: string };
  ville: string;
  quartier: string;
  description: string;
  marque: string | null;
  anneeAchat: number | null;
  couleur: string | null;
  reference: string | null;
  statut: 'ACTIVE' | 'VENDUE' | 'EN_ATTENTE' | 'REJETEE' | 'ARCHIVEE';
  publieeLe: string | null;
  photos: { url: string; thumb: string; principale: boolean }[];
  vendeur: { prenom: string; ville: string; membreDepuis: string; annoncesActives: number };
  apercu: boolean;
}

const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** « hp-elitebook-840-g6-3f9a2c-<uuid> » → l'identifiant de l'annonce (null si l'adresse est invalide). */
export const idFromRef = (ref: string) => UUID.exec(ref)?.[1].toLowerCase() ?? null;

export const fetchFiche = (id: string) => api<AnnoncePublique>(`/annonces/${id}`);

export const STATUT_APERCU: Record<AnnoncePublique['statut'], string> = {
  ACTIVE: '',
  VENDUE: '',
  EN_ATTENTE:
    'Aperçu — statut : En attente. Cette annonce attend la validation de l’équipe ; les acheteurs ne la voient pas encore.',
  REJETEE: 'Aperçu — statut : Rejetée. Les acheteurs ne voient pas cette annonce.',
  ARCHIVEE: 'Aperçu — statut : Archivée. Les acheteurs ne voient plus cette annonce.',
};

/**
 * Lien à partager (US-16) : page de l'API avec les balises Open Graph (photo, titre, prix) lues par
 * WhatsApp et Facebook, qui renvoie aussitôt vers la fiche. La fiche elle-même n'a pas ces balises.
 */
export const partageUrl = (id: string) => `${API_BASE}/partage/annonce/${id}`;

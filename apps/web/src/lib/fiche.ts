/** Fiche produit (US-14) : GET /annonces/:id. */
import { api } from '../api/client';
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
    'Aperçu : cette annonce attend la validation de l’équipe. Elle n’est pas encore visible par les acheteurs.',
  REJETEE: 'Aperçu : cette annonce a été refusée. Elle n’est pas visible par les acheteurs.',
  ARCHIVEE: 'Aperçu : cette annonce est archivée. Elle n’est plus visible par les acheteurs.',
};

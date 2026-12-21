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

/**
 * Identifiant anonyme du navigateur (US-19) : un UUID tiré au hasard, gardé dans ce navigateur, sans lien
 * avec un compte. Il sert seulement à ne compter qu'une vue par visiteur et par annonce sur 24 h ; l'API
 * n'en garde qu'une empreinte. Sans stockage possible (navigation privée stricte), il vit le temps de la page.
 */
export const VISITEUR_KEY = 'secondtech.visiteur';
const UUID_VISITEUR = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let visiteurMemoire: string | null = null;

const nouvelUuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export function visiteurId(): string {
  try {
    const garde = localStorage.getItem(VISITEUR_KEY);
    if (garde && UUID_VISITEUR.test(garde)) return garde;
    const id = nouvelUuid();
    localStorage.setItem(VISITEUR_KEY, id);
    return id;
  } catch {
    return (visiteurMemoire ??= nouvelUuid());
  }
}

/** Signale l'ouverture de la fiche (US-19). Sans attente ni erreur visible : la vue est un simple indicateur. */
export const compterVue = (id: string) =>
  api<void>(`/annonces/${id}/vue`, { method: 'POST', json: { visiteur: visiteurId() }, keepalive: true }).catch(
    () => undefined,
  );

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

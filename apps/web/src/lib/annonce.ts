/**
 * Règles d'une annonce (CDC Épic 2) — mêmes limites que CreateAnnonceDto côté API (US-09).
 * DESCRIPTION_MIN : 80 caractères (arbitrage proposé, carte « Points à arbitrer » n° 1), 500 conseillés.
 */
import { normalizePhone, PHONE_ERROR } from './phone';

export const TITRE_MIN = 5;
export const TITRE_MAX = 80;
export const DESCRIPTION_MIN = 80;
export const DESCRIPTION_CONSEILLEE = 500;
export const DESCRIPTION_MAX = 4000;
export const PRIX_MIN = 100;
export const PRIX_MAX = 100_000_000;
export const QUARTIER_MAX = 80;
export const ANNEE_MIN = 1990;
export const PHOTOS_MIN = 1;
export const PHOTOS_MAX = 6;

export const ETATS = [
  { value: 'NEUF', label: 'Neuf' },
  { value: 'TRES_BON_ETAT', label: 'Très bon état' },
  { value: 'BON_ETAT', label: 'Bon état' },
  { value: 'FONCTIONNEL', label: 'Fonctionnel' },
  { value: 'POUR_PIECES', label: 'Pour pièces' },
] as const;
export type Etat = (typeof ETATS)[number]['value'];

export interface DepotForm {
  titre: string;
  categorieId: string;
  etat: Etat | '';
  description: string;
  marque: string;
  anneeAchat: string;
  couleur: string;
  reference: string;
  /** Chiffres uniquement, ex. « 185000 » (affiché « 185 000 ») */
  prix: string;
  negociable: boolean;
  ville: string;
  quartier: string;
  telephone: string;
  whatsapp: string;
}

export const EMPTY_FORM: DepotForm = {
  titre: '',
  categorieId: '',
  etat: '',
  description: '',
  marque: '',
  anneeAchat: '',
  couleur: '',
  reference: '',
  prix: '',
  negociable: false,
  ville: '',
  quartier: '',
  telephone: '',
  whatsapp: '',
};

export type DepotField = keyof DepotForm | 'photos';
export type DepotErrors = Partial<Record<DepotField, string>>;

export const STEPS = ['Produit', 'Photos', 'Prix & contact'] as const;

/** Champs vérifiés à chaque étape, dans l'ordre d'affichage (le premier en erreur reçoit le focus). */
export const STEP_FIELDS: DepotField[][] = [
  ['titre', 'categorieId', 'etat', 'description', 'anneeAchat'],
  ['photos'],
  ['prix', 'ville', 'quartier', 'telephone', 'whatsapp'],
];

/** « 185000 » → « 185 000 » */
export function formatPrix(digits: string): string {
  return digits
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const len = (s: string) => s.trim().length;

export function validateStep(step: number, f: DepotForm, photoCount: number, now = new Date()): DepotErrors {
  const e: DepotErrors = {};
  if (step === 0) {
    if (!len(f.titre)) e.titre = 'Le titre est obligatoire';
    else if (len(f.titre) < TITRE_MIN) e.titre = `Le titre doit contenir au moins ${TITRE_MIN} caractères`;
    else if (len(f.titre) > TITRE_MAX) e.titre = `Le titre ne doit pas dépasser ${TITRE_MAX} caractères`;
    if (!f.categorieId) e.categorieId = 'Choisissez une catégorie';
    if (!f.etat) e.etat = 'Indiquez l’état du produit';
    if (!len(f.description)) e.description = 'La description est obligatoire';
    else if (len(f.description) < DESCRIPTION_MIN)
      e.description = `Encore ${DESCRIPTION_MIN - len(f.description)} caractères minimum (${DESCRIPTION_MIN} au total)`;
    else if (len(f.description) > DESCRIPTION_MAX)
      e.description = `La description ne doit pas dépasser ${DESCRIPTION_MAX} caractères`;
    if (f.anneeAchat) {
      const y = Number(f.anneeAchat);
      if (!/^\d{4}$/.test(f.anneeAchat) || y < ANNEE_MIN || y > now.getFullYear())
        e.anneeAchat = `Année entre ${ANNEE_MIN} et ${now.getFullYear()}`;
    }
  }
  if (step === 1) {
    if (photoCount < PHOTOS_MIN) e.photos = 'Ajoutez au moins une photo';
    else if (photoCount > PHOTOS_MAX) e.photos = `${PHOTOS_MAX} photos maximum`;
  }
  if (step === 2) {
    const prix = Number(f.prix);
    if (!f.prix) e.prix = 'Le prix est obligatoire';
    else if (prix < PRIX_MIN) e.prix = `Le prix doit être d’au moins ${formatPrix(String(PRIX_MIN))} FCFA`;
    else if (prix > PRIX_MAX) e.prix = `Le prix ne doit pas dépasser ${formatPrix(String(PRIX_MAX))} FCFA`;
    if (!f.ville) e.ville = 'Choisissez une ville';
    if (!len(f.quartier)) e.quartier = 'Le quartier est obligatoire';
    else if (len(f.quartier) > QUARTIER_MAX) e.quartier = `${QUARTIER_MAX} caractères maximum`;
    if (!len(f.telephone)) e.telephone = 'Le numéro de téléphone est obligatoire';
    else if (!normalizePhone(f.telephone)) e.telephone = PHONE_ERROR;
    if (len(f.whatsapp) && !normalizePhone(f.whatsapp)) e.whatsapp = PHONE_ERROR;
  }
  return e;
}

/** Première étape incomplète (pour « Publier »), ou -1 si tout est valide. */
export function firstInvalidStep(f: DepotForm, photoCount: number): number {
  return STEPS.findIndex((_, i) => Object.keys(validateStep(i, f, photoCount)).length > 0);
}

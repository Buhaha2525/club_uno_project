import { AnnonceStatut, EtatProduit } from '../../common/enums';
import { AnnonceCardDto, AnnoncePubliqueDto } from './dto/annonce-response.dto';

/**
 * Mise en forme des photos pour l'affichage (US-08).
 * Vignette du catalogue : 4:3, recadrée automatiquement par Cloudinary sur le sujet de la photo
 * (g_auto), 480 px de large. Une photo en portrait devient ainsi une vignette 4:3 sans bandes.
 */
export const THUMB_TRANSFORMATION = 'c_fill,g_auto,ar_4:3,w_480';

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

/**
 * URL de la vignette 4:3. Pour Cloudinary, la transformation est ajoutée devant celles déjà présentes
 * (f_auto,q_auto). En stockage local (développement), l'URL d'origine : le site recadre en CSS.
 */
export function thumb(url: string): string;
export function thumb(url: string | null): string | null;
export function thumb(url: string | null): string | null {
  if (!url) return null;
  const m = CLOUDINARY_UPLOAD.exec(url);
  if (!m || m[2].startsWith(`${THUMB_TRANSFORMATION}/`)) return url;
  return `${m[1]}${THUMB_TRANSFORMATION}/${m[2]}`;
}

/** Ligne SQL du catalogue → carte légère (US-10). */
export interface CardRow {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  etat: EtatProduit;
  ville: string;
  photo: string | null;
  publieeLe: Date;
}

export function toCard(r: CardRow): AnnonceCardDto {
  return {
    id: r.id,
    slug: r.slug,
    titre: r.titre,
    prix: r.prix,
    etat: r.etat,
    ville: r.ville,
    thumb: thumb(r.photo),
    publieeLe: r.publieeLe,
  };
}

/** Grande photo de la fiche : 1080 px de large au plus, suffisant pour un téléphone (US-14). */
export const LARGE_TRANSFORMATION = 'c_limit,w_1080';

export function large(url: string): string {
  const m = CLOUDINARY_UPLOAD.exec(url);
  if (!m || m[2].startsWith(`${LARGE_TRANSFORMATION}/`)) return url;
  return `${m[1]}${LARGE_TRANSFORMATION}/${m[2]}`;
}

/** Ligne SQL de la fiche publique (annonce + catégorie + vendeur). */
export interface PublicRow {
  id: string;
  slug: string;
  titre: string;
  prix: number;
  negociable: boolean;
  etat: EtatProduit;
  categorie_nom: string;
  categorie_slug: string;
  ville: string;
  quartier: string;
  description: string;
  marque: string | null;
  annee_achat: number | null;
  couleur: string | null;
  reference: string | null;
  statut: AnnonceStatut;
  publiee_le: Date | null;
  vendeur_prenom: string;
  vendeur_ville: string;
  membre_depuis: Date;
  annonces_actives: number;
}

/** Fiche publique : seulement ce que le public peut voir (jamais le nom de famille ni les numéros). */
export function toPublicDetail(
  r: PublicRow,
  photos: { url: string; principale: boolean }[],
  apercu: boolean,
): AnnoncePubliqueDto {
  return {
    id: r.id,
    slug: r.slug,
    titre: r.titre,
    prix: r.prix,
    negociable: r.negociable,
    etat: r.etat,
    categorie: { nom: r.categorie_nom, slug: r.categorie_slug },
    ville: r.ville,
    quartier: r.quartier,
    description: r.description,
    marque: r.marque,
    anneeAchat: r.annee_achat,
    couleur: r.couleur,
    reference: r.reference,
    statut: r.statut,
    publieeLe: r.publiee_le,
    photos: photos.map((p) => ({ url: large(p.url), thumb: thumb(p.url), principale: p.principale })),
    vendeur: {
      prenom: r.vendeur_prenom,
      ville: r.vendeur_ville,
      membreDepuis: r.membre_depuis,
      annoncesActives: r.annonces_actives,
    },
    apercu,
  };
}

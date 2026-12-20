import { AnnonceStatut, EtatProduit } from '../../../common/enums';

/** Réponse de POST /annonces */
export class AnnonceCreeeDto {
  id!: string;
  slug!: string;
  titre!: string;
  statut!: AnnonceStatut;
  /** false quand la même référence d'envoi avait déjà créé l'annonce (requête rejouée) */
  nouvelle!: boolean;
}

/** Une ligne de GET /vendeur/annonces */
export class MonAnnonceDto {
  id!: string;
  slug!: string;
  titre!: string;
  prix!: number;
  statut!: AnnonceStatut;
  motifRejet!: string | null;
  vues!: number;
  createdAt!: Date;
  /** Photo principale, taille d'origine */
  photo!: string | null;
  /** Vignette 4:3 de la photo principale (catalogue, listes) */
  thumb!: string | null;
  nbPhotos!: number;
}

export class PhotoDetailDto {
  publicId!: string;
  url!: string;
  /** Vignette 4:3 */
  thumb!: string;
  position!: number;
  principale!: boolean;
}

export class CategorieResumeDto {
  id!: string;
  nom!: string;
  slug!: string;
}

/** GET /vendeur/annonces/:id et réponse de PATCH /annonces/:id : tout ce qu'il faut pour le formulaire de modification. */
export class AnnonceDetailDto {
  id!: string;
  slug!: string;
  titre!: string;
  categorie!: CategorieResumeDto;
  etat!: EtatProduit;
  description!: string;
  prix!: number;
  negociable!: boolean;
  ville!: string;
  quartier!: string;
  /** 9 chiffres, sans +221 */
  telephone!: string;
  whatsapp!: string | null;
  marque!: string | null;
  anneeAchat!: number | null;
  couleur!: string | null;
  reference!: string | null;
  statut!: AnnonceStatut;
  /** Renseigné quand l'annonce a été rejetée ; effacé à la modification */
  motifRejet!: string | null;
  vues!: number;
  publieeLe!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;
  /** Dans l'ordre d'affichage */
  photos!: PhotoDetailDto[];
}

/** Carte du catalogue : réponse légère, jamais de numéro de téléphone (US-10). */
export class AnnonceCardDto {
  id!: string;
  slug!: string;
  titre!: string;
  prix!: number;
  etat!: EtatProduit;
  ville!: string;
  /** Vignette 4:3 de la photo principale (WEBP/AVIF automatique chez Cloudinary) */
  thumb!: string | null;
  /** Date de mise en ligne (validation) */
  publieeLe!: Date;
}

export class PageAnnoncesDto {
  items!: AnnonceCardDto[];
  page!: number;
  limit!: number;
  /** Nombre total d'annonces correspondantes */
  total!: number;
  /** Il reste des annonces après cette page */
  hasMore!: boolean;
}

/** Photo de la fiche (US-14) */
export class PhotoPubliqueDto {
  /** Grande taille (1080 px, format et qualité automatiques chez Cloudinary) */
  url!: string;
  /** Vignette 4:3 */
  thumb!: string;
  principale!: boolean;
}

/** Vendeur vu par le public : jamais de nom de famille ni de numéro (US-14) */
export class VendeurPublicDto {
  prenom!: string;
  ville!: string;
  /** Date de création du compte */
  membreDepuis!: Date;
  /** Annonces en ligne de ce vendeur */
  annoncesActives!: number;
}

/** GET /annonces/:id : fiche produit publique (US-14). Sans téléphone ni WhatsApp (contact : US-15). */
export class AnnoncePubliqueDto {
  id!: string;
  slug!: string;
  titre!: string;
  prix!: number;
  negociable!: boolean;
  etat!: EtatProduit;
  categorie!: { nom: string; slug: string };
  ville!: string;
  quartier!: string;
  description!: string;
  marque!: string | null;
  anneeAchat!: number | null;
  couleur!: string | null;
  reference!: string | null;
  /** ACTIVE ou VENDUE pour le public ; autre statut seulement en aperçu */
  statut!: AnnonceStatut;
  publieeLe!: Date | null;
  /** Photo principale d'abord, puis dans l'ordre choisi par le vendeur */
  photos!: PhotoPubliqueDto[];
  vendeur!: VendeurPublicDto;
  /** true : annonce non publique, visible seulement par son vendeur ou un admin */
  apercu!: boolean;
}

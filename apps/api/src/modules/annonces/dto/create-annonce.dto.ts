import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  Matches,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EtatProduit } from '../../../common/enums';
import { IsSenegalPhone } from '../../../common/is-senegal-phone.validator';
import { normalizePhone } from '../../../common/phone.util';
import { VILLES } from '../../auth/villes';
import { PHOTOS_MAX } from '../photo.entity';

/** Mêmes limites que le formulaire (apps/web/src/lib/annonce.ts). */
export const ANNONCE_LIMITS = {
  titreMin: 5,
  titreMax: 80,
  descriptionMin: 80,
  descriptionMax: 4000,
  prixMin: 100,
  prixMax: 100_000_000,
  anneeMin: 1990,
};

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class PhotoInputDto {
  @IsString({ message: 'Photo invalide' })
  @MaxLength(200, { message: 'Photo invalide' })
  publicId!: string;

  /** Réponse de Cloudinary (US-07) : version et signature de la photo reçue */
  @IsOptional()
  @IsInt({ message: 'Photo invalide' })
  @Min(1, { message: 'Photo invalide' })
  version?: number;

  @IsOptional()
  @Matches(/^[0-9a-f]{40}$/, { message: 'Photo invalide' })
  signature?: string;

  @IsOptional()
  @IsBoolean({ message: 'Photo invalide' })
  principale?: boolean;
}

export class CreateAnnonceDto {
  @Transform(trim)
  @IsString({ message: 'Le titre est obligatoire' })
  @IsNotEmpty({ message: 'Le titre est obligatoire' })
  @MinLength(ANNONCE_LIMITS.titreMin, {
    message: `Le titre doit contenir au moins ${ANNONCE_LIMITS.titreMin} caractères`,
  })
  @MaxLength(ANNONCE_LIMITS.titreMax, {
    message: `Le titre ne doit pas dépasser ${ANNONCE_LIMITS.titreMax} caractères`,
  })
  titre!: string;

  @IsUUID('all', { message: 'Choisissez une catégorie' })
  categorieId!: string;

  @IsEnum(EtatProduit, { message: 'Indiquez l’état du produit' })
  etat!: EtatProduit;

  @Transform(trim)
  @IsString({ message: 'La description est obligatoire' })
  @IsNotEmpty({ message: 'La description est obligatoire' })
  @MinLength(ANNONCE_LIMITS.descriptionMin, {
    message: `La description doit contenir au moins ${ANNONCE_LIMITS.descriptionMin} caractères`,
  })
  @MaxLength(ANNONCE_LIMITS.descriptionMax, {
    message: `La description ne doit pas dépasser ${ANNONCE_LIMITS.descriptionMax} caractères`,
  })
  description!: string;

  @IsInt({ message: 'Le prix doit être un nombre entier en FCFA' })
  @Min(ANNONCE_LIMITS.prixMin, { message: `Le prix doit être d’au moins ${ANNONCE_LIMITS.prixMin} FCFA` })
  @Max(ANNONCE_LIMITS.prixMax, { message: 'Prix trop élevé' })
  prix!: number;

  @IsOptional()
  @IsBoolean({ message: 'Valeur invalide' })
  negociable?: boolean;

  @IsIn(VILLES as readonly string[], { message: 'Choisissez une ville dans la liste' })
  ville!: string;

  @Transform(trim)
  @IsString({ message: 'Le quartier est obligatoire' })
  @IsNotEmpty({ message: 'Le quartier est obligatoire' })
  @MaxLength(80, { message: 'Le quartier ne doit pas dépasser 80 caractères' })
  quartier!: string;

  @IsSenegalPhone()
  telephone!: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsSenegalPhone()
  whatsapp?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'La marque ne doit pas dépasser 60 caractères' })
  marque?: string;

  @Transform(({ value }) =>
    value === '' || value === null ? undefined : typeof value === 'string' ? Number(value) : value,
  )
  @IsOptional()
  @IsInt({ message: 'Année d’achat invalide' })
  @Min(ANNONCE_LIMITS.anneeMin, { message: `Année d’achat entre ${ANNONCE_LIMITS.anneeMin} et aujourd’hui` })
  @Max(new Date().getFullYear() + 1, { message: `Année d’achat entre ${ANNONCE_LIMITS.anneeMin} et aujourd’hui` })
  anneeAchat?: number;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'La couleur ne doit pas dépasser 40 caractères' })
  couleur?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'La référence ne doit pas dépasser 80 caractères' })
  reference?: string;

  @IsArray({ message: 'Ajoutez au moins une photo' })
  @ArrayMinSize(1, { message: 'Ajoutez au moins une photo' })
  @ArrayMaxSize(PHOTOS_MAX, { message: `${PHOTOS_MAX} photos maximum` })
  @ValidateNested({ each: true })
  @Type(() => PhotoInputDto)
  photos!: PhotoInputDto[];

  /** Référence d'envoi générée par le navigateur (rejouer la requête ne crée pas de doublon) */
  @IsOptional()
  @IsUUID('all', { message: 'Référence d’envoi invalide' })
  clientRef?: string;
}

/** Numéros au format stocké (9 chiffres). */
export const phone9 = (v: string) => normalizePhone(v)!;

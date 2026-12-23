import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AnnonceStatut, EtatProduit } from '../../../common/enums';

/** GET /admin/annonces : file de modération (EN_ATTENTE par défaut). */
export class QueryAdminAnnoncesDto {
  @ApiPropertyOptional({ enum: AnnonceStatut, default: AnnonceStatut.EN_ATTENTE })
  @IsOptional()
  @IsEnum(AnnonceStatut, { message: 'Statut inconnu' })
  statut?: AnnonceStatut;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export const MOTIF_LIMITES = { min: 3, max: 500 };

/** POST /admin/annonces/:id/rejeter : motif obligatoire, montré au vendeur. */
export class RejeterDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Indiquez le motif du rejet' })
  @MinLength(MOTIF_LIMITES.min, { message: 'Indiquez le motif du rejet' })
  @MaxLength(MOTIF_LIMITES.max, { message: `Le motif ne doit pas dépasser ${MOTIF_LIMITES.max} caractères` })
  motif!: string;
}

export class AdminPhotoDto {
  url!: string;
  /** Vignette 4:3 */
  thumb!: string;
  /** Grande taille (aperçu) */
  large!: string;
  principale!: boolean;
}

export class AdminAnnonceDto {
  id!: string;
  slug!: string;
  titre!: string;
  description!: string;
  prix!: number;
  negociable!: boolean;
  etat!: EtatProduit;
  ville!: string;
  quartier!: string;
  marque!: string | null;
  anneeAchat!: number | null;
  statut!: AnnonceStatut;
  motifRejet!: string | null;
  vues!: number;
  createdAt!: Date;
  /** Depuis quand l'annonce attend (création, ou dernière modification / réactivation) */
  enAttenteDepuis!: Date;
  categorie!: { nom: string; slug: string };
  /** Sans numéro de téléphone : l'admin n'a pas besoin des coordonnées pour modérer */
  vendeur!: { id: string; prenom: string; nom: string; ville: string; statut: string; membreDepuis: Date };
  /** Principale d'abord, puis dans l'ordre choisi par le vendeur */
  photos!: AdminPhotoDto[];
}

export class PageAdminAnnoncesDto {
  items!: AdminAnnonceDto[];
  total!: number;
  page!: number;
  limit!: number;
}

export class ModerationResultDto {
  id!: string;
  statut!: AnnonceStatut;
  message!: string;
}

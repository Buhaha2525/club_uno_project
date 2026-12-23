import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);

/** POST /admin/categories : le slug est généré à partir du nom. */
export class CreateCategoryDto {
  @Transform(trim)
  @IsString({ message: 'Indiquez le nom de la catégorie' })
  @MinLength(2, { message: 'Le nom doit faire au moins 2 caractères' })
  @MaxLength(80, { message: 'Le nom ne doit pas dépasser 80 caractères' })
  nom!: string;
}

/** PATCH /admin/categories/:id : renommer, changer l'ordre, masquer / afficher. */
export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Indiquez le nom de la catégorie' })
  @MinLength(2, { message: 'Le nom doit faire au moins 2 caractères' })
  @MaxLength(80, { message: 'Le nom ne doit pas dépasser 80 caractères' })
  nom?: string;

  @ApiPropertyOptional({ description: 'Position dans les listes (1 = en premier)' })
  @IsOptional()
  @IsInt({ message: 'Ordre invalide' })
  @Min(1, { message: 'Ordre invalide' })
  @Max(999, { message: 'Ordre invalide' })
  ordre?: number;

  @ApiPropertyOptional({ description: 'false : masquée du catalogue et du formulaire de dépôt' })
  @IsOptional()
  @IsBoolean({ message: 'Valeur invalide pour « visible »' })
  actif?: boolean;
}

export class AdminCategoryDto {
  id!: string;
  nom!: string;
  slug!: string;
  icone!: string;
  ordre!: number;
  actif!: boolean;
  /** Toutes les annonces de la catégorie, quel que soit leur statut */
  annonces!: number;
  /** Annonces en ligne */
  actives!: number;
}

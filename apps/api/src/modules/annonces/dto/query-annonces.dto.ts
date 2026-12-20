import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const CATALOGUE = { limitDefaut: 20, limitMax: 48 } as const;

const trimOrUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

/**
 * Paramètres de GET /annonces (catalogue public, US-10).
 * `categorie` et `q` sont la base des filtres (US-11) et de la recherche tolérante aux fautes (US-12).
 */
export class QueryAnnoncesDto {
  /** Numéro de page, à partir de 1 */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page invalide' })
  @Min(1, { message: 'Page invalide' })
  @Max(10_000, { message: 'Page invalide' })
  page: number = 1;

  /** Annonces par page : 20 par défaut, 48 maximum */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Nombre d’annonces par page invalide' })
  @Min(1, { message: 'Nombre d’annonces par page invalide' })
  @Max(CATALOGUE.limitMax, { message: `${CATALOGUE.limitMax} annonces maximum par page` })
  limit: number = CATALOGUE.limitDefaut;

  /** Slug de catégorie, ex. ordinateurs-portables */
  @IsOptional()
  @Transform(trimOrUndefined)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'Catégorie invalide' })
  @MaxLength(80, { message: 'Catégorie invalide' })
  categorie?: string;

  /** Mot-clé cherché dans le titre et la description (sans tenir compte des majuscules ni des accents) */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString({ message: 'Recherche invalide' })
  @MaxLength(100, { message: 'Recherche trop longue (100 caractères maximum)' })
  q?: string;
}

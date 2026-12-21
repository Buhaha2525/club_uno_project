import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidationArguments,
} from 'class-validator';
import { VILLES } from '../../auth/villes';

export const CATALOGUE = { limitDefaut: 20, limitMax: 48, prixMax: 100_000_000 } as const;

/** Tris du catalogue (US-13) */
export const TRIS = ['recent', 'prix_asc', 'prix_desc'] as const;
export type Tri = (typeof TRIS)[number];

/** Filtre d'état (US-11) : « occasion » = tous les états sauf Neuf. */
export const ETATS_FILTRE = ['neuf', 'occasion'] as const;
export type EtatFiltre = (typeof ETATS_FILTRE)[number];

/** Le prix maximum ne peut pas être inférieur au prix minimum. */
function AuMoins(champ: string, message: string) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'auMoins',
      target: target.constructor,
      propertyName,
      options: { message },
      validator: {
        validate: (value: unknown, args: ValidationArguments) => {
          const min = (args.object as Record<string, unknown>)[champ];
          return typeof value !== 'number' || typeof min !== 'number' || value >= min;
        },
      },
    });
}

const prix = (message: string) => [
  IsOptional(),
  Type(() => Number),
  IsInt({ message }),
  Min(0, { message }),
  Max(CATALOGUE.prixMax, { message }),
];

function applyAll(decorators: PropertyDecorator[]): PropertyDecorator {
  return (target, key) => decorators.forEach((d) => d(target, key));
}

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

  /** neuf, ou occasion (tous les états sauf Neuf) */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value))
  @IsIn(ETATS_FILTRE, { message: 'État : neuf ou occasion' })
  etat?: EtatFiltre;

  /** Prix minimum en FCFA (inclus) */
  @applyAll(prix('Prix minimum invalide'))
  prixMin?: number;

  /** Prix maximum en FCFA (inclus) */
  @applyAll(prix('Prix maximum invalide'))
  @AuMoins('prixMin', 'Le prix maximum doit être supérieur ou égal au prix minimum')
  prixMax?: number;

  /** Ville de l'annonce, dans la liste des villes du Sénégal */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsIn(VILLES as readonly string[], { message: 'Choisissez une ville dans la liste' })
  ville?: string;

  /** Ordre : recent (par défaut, date de publication décroissante), prix_asc, prix_desc */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsIn(TRIS, { message: 'Tri : recent, prix_asc ou prix_desc' })
  sort?: Tri = 'recent';

  /** Mot-clé cherché dans le titre et la description (sans tenir compte des majuscules ni des accents) */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString({ message: 'Recherche invalide' })
  @MaxLength(100, { message: 'Recherche trop longue (100 caractères maximum)' })
  q?: string;
}

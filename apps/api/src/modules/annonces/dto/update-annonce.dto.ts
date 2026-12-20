import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { IsSenegalPhone } from '../../../common/is-senegal-phone.validator';
import { ANNONCE_LIMITS, CreateAnnonceDto, trim } from './create-annonce.dto';

/** '' ou null : effacer le champ facultatif ; absent : ne pas y toucher. */
const emptyToNull = ({ value }: { value: unknown }) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? null : trim({ value });

const FACULTATIFS = ['whatsapp', 'marque', 'anneeAchat', 'couleur', 'reference', 'clientRef'] as const;

/**
 * PATCH /annonces/:id : tous les champs sont facultatifs ; seuls ceux envoyés changent.
 * Les photos, si elles sont envoyées, remplacent toutes les photos de l'annonce (1 à 6).
 * Les champs facultatifs (WhatsApp, marque…) s'effacent avec '' ou null.
 */
export class UpdateAnnonceDto extends PartialType(OmitType(CreateAnnonceDto, FACULTATIFS)) {
  @Transform(emptyToNull)
  @IsOptional()
  @IsSenegalPhone()
  whatsapp?: string | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'La marque ne doit pas dépasser 60 caractères' })
  marque?: string | null;

  @Transform(({ value }) => (value === '' || value === null ? null : typeof value === 'string' ? Number(value) : value))
  @IsOptional()
  @IsInt({ message: 'Année d’achat invalide' })
  @Min(ANNONCE_LIMITS.anneeMin, { message: `Année d’achat entre ${ANNONCE_LIMITS.anneeMin} et aujourd’hui` })
  @Max(new Date().getFullYear() + 1, { message: `Année d’achat entre ${ANNONCE_LIMITS.anneeMin} et aujourd’hui` })
  anneeAchat?: number | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'La couleur ne doit pas dépasser 40 caractères' })
  couleur?: string | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'La référence ne doit pas dépasser 80 caractères' })
  reference?: string | null;
}

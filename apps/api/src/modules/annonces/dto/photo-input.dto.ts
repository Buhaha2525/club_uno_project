import { IsBoolean, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

/** Photo d'une annonce, déjà envoyée au stockage (POST /uploads/signature puis envoi direct). */
export class PhotoInputDto {
  /** Identifiant renvoyé par le stockage (Cloudinary : public_id ; local : annonces/<vendeur>/<fichier>) */
  @IsString({ message: 'Photo invalide' })
  @MaxLength(200, { message: 'Photo invalide' })
  publicId!: string;

  /** Réponse de Cloudinary (US-07) : version de la photo reçue */
  @IsOptional()
  @IsInt({ message: 'Photo invalide' })
  @Min(1, { message: 'Photo invalide' })
  version?: number;

  /** Réponse de Cloudinary (US-07) : signature de la photo reçue */
  @IsOptional()
  @Matches(/^[0-9a-f]{40}$/, { message: 'Photo invalide' })
  signature?: string;

  /** Photo affichée dans le catalogue ; une seule par annonce (la première si aucune) */
  @IsOptional()
  @IsBoolean({ message: 'Photo invalide' })
  principale?: boolean;
}

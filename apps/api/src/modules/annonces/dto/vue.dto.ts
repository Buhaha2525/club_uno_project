import { IsOptional, IsUUID } from 'class-validator';

/** POST /annonces/:id/vue (US-19). */
export class VueDto {
  /** Identifiant anonyme du navigateur (UUID gardé dans le navigateur, sans lien avec un compte) */
  @IsOptional()
  @IsUUID('all', { message: 'Identifiant de visiteur invalide' })
  visiteur?: string;
}

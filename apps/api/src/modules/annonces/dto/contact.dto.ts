import { IsIn } from 'class-validator';

export const CANAUX = ['whatsapp', 'appel'] as const;
export type Canal = (typeof CANAUX)[number];

/** POST /annonces/:id/contact (US-15) */
export class ContactDto {
  /** whatsapp : conversation avec message pré-rempli ; appel : clavier du téléphone */
  @IsIn(CANAUX, { message: 'Canal : whatsapp ou appel' })
  canal!: Canal;
}

/** Lien à ouvrir, seulement après le clic : le numéro n'est jamais dans la page. */
export class ContactLinkDto {
  /** https://wa.me/221…?text=… ou tel:+221… */
  url!: string;
}

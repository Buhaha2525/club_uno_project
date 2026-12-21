import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { AnnonceStatut } from '../../../common/enums';
import { ACTIONS_STATUT, ActionStatut } from '../annonce-status';

/** POST /annonces/:id/statut (US-18). */
export class ChangeStatutDto {
  @ApiProperty({ enum: ACTIONS_STATUT })
  @IsIn(ACTIONS_STATUT, { message: 'Action inconnue : vendue, archiver ou reactiver' })
  action!: ActionStatut;
}

export class StatutChangeDto {
  id!: string;
  statut!: AnnonceStatut;
  /** Message de confirmation à afficher au vendeur */
  message!: string;
}

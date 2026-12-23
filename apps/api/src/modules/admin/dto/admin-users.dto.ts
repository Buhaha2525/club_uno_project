import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { UserStatut } from '../../../common/enums';

/** GET /admin/users */
export class QueryAdminUsersDto {
  @ApiPropertyOptional({ enum: UserStatut })
  @IsOptional()
  @IsEnum(UserStatut, { message: 'Statut inconnu' })
  statut?: UserStatut;

  /** Prénom, nom, ville, ou numéro complet (77 123 45 67) */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(60)
  q?: string;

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

/** PATCH /admin/users/:id/statut */
export class StatutVendeurDto {
  @ApiProperty({ enum: [UserStatut.SUSPENDU, UserStatut.ACTIF] })
  @IsIn([UserStatut.SUSPENDU, UserStatut.ACTIF], { message: 'Statut attendu : SUSPENDU ou ACTIF' })
  statut!: UserStatut.SUSPENDU | UserStatut.ACTIF;
}

export class AdminVendeurDto {
  id!: string;
  prenom!: string;
  nom!: string;
  /** Jamais le numéro complet : +221 77 ••• •• 67 */
  telephoneMasque!: string;
  ville!: string;
  statut!: UserStatut;
  inscritLe!: Date;
  annonces!: { total: number; actives: number; enAttente: number };
}

export class PageAdminVendeursDto {
  items!: AdminVendeurDto[];
  total!: number;
  page!: number;
  limit!: number;
}

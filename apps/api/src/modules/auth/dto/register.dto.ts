import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsSenegalPhone } from '../../../common/is-senegal-phone.validator';
import { VILLES } from '../villes';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RegisterDto {
  @Transform(trim)
  @IsString({ message: 'Le prénom est obligatoire' })
  @IsNotEmpty({ message: 'Le prénom est obligatoire' })
  @MaxLength(60, { message: 'Le prénom ne doit pas dépasser 60 caractères' })
  prenom!: string;

  @Transform(trim)
  @IsString({ message: 'Le nom est obligatoire' })
  @IsNotEmpty({ message: 'Le nom est obligatoire' })
  @MaxLength(60, { message: 'Le nom ne doit pas dépasser 60 caractères' })
  nom!: string;

  @IsSenegalPhone()
  telephone!: string;

  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : trim({ value })))
  @IsOptional()
  @IsEmail({}, { message: 'Adresse email invalide' })
  @MaxLength(120, { message: 'L’email ne doit pas dépasser 120 caractères' })
  email?: string;

  @IsString({ message: 'Le mot de passe est obligatoire' })
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  @MaxLength(72, { message: 'Le mot de passe ne doit pas dépasser 72 caractères' })
  password!: string;

  @IsIn(VILLES as readonly string[], { message: 'Choisissez une ville dans la liste' })
  ville!: string;
}

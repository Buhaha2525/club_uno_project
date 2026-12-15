import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsSenegalPhone } from '../../../common/is-senegal-phone.validator';

export class LoginDto {
  @IsSenegalPhone()
  telephone!: string;

  @IsString({ message: 'Le mot de passe est obligatoire' })
  @MinLength(1, { message: 'Le mot de passe est obligatoire' })
  @MaxLength(72, { message: 'Le mot de passe ne doit pas dépasser 72 caractères' })
  password!: string;
}

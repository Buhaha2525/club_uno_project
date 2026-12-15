import { Matches } from 'class-validator';
import { IsSenegalPhone } from '../../../common/is-senegal-phone.validator';

export class VerifyOtpDto {
  @IsSenegalPhone()
  telephone!: string;

  @Matches(/^\d{6}$/, { message: 'Le code contient 6 chiffres' })
  code!: string;
}

export class ResendOtpDto {
  @IsSenegalPhone()
  telephone!: string;
}

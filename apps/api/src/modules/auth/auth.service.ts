import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UserStatut } from '../../common/enums';
import { maskPhone, normalizePhone } from '../../common/phone.util';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { OtpSender } from './otp-sender';

export const BCRYPT_ROUNDS = 12;
export const PHONE_TAKEN_MESSAGE = 'Ce numéro est déjà associé à un compte. Connectez-vous.';

export interface RegisterResult {
  message: string;
  telephone: string;
  telephoneMasque: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly otp: OtpSender,
  ) {}

  /**
   * Inscription d'un vendeur (US-01).
   * - le numéro est normalisé sur 9 chiffres et sert d'identifiant ;
   * - un numéro déjà vérifié (compte actif ou suspendu) → 409 ;
   * - un compte jamais vérifié est mis à jour avec les nouvelles infos et reçoit un nouveau code ;
   * - le compte reste EN_ATTENTE_OTP jusqu'à la vérification par SMS (US-02).
   */
  async register(dto: RegisterDto): Promise<RegisterResult> {
    const telephone = normalizePhone(dto.telephone)!;
    const existing = await this.users.findByPhone(telephone);
    if (existing && existing.statut !== UserStatut.EN_ATTENTE_OTP) {
      throw new ConflictException({
        statusCode: 409,
        message: PHONE_TAKEN_MESSAGE,
        errors: { telephone: PHONE_TAKEN_MESSAGE },
      });
    }

    await this.users.save({
      id: existing?.id,
      prenom: dto.prenom,
      nom: dto.nom,
      telephone,
      email: dto.email?.toLowerCase() ?? null,
      ville: dto.ville,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      statut: UserStatut.EN_ATTENTE_OTP,
    });

    await this.otp.send(telephone);

    return {
      message: `Compte créé. Un code de vérification va être envoyé au ${maskPhone(telephone)}.`,
      telephone,
      telephoneMasque: maskPhone(telephone),
    };
  }
}

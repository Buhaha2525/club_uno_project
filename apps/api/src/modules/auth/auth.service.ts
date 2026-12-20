import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role, UserStatut } from '../../common/enums';
import { maskPhone, normalizePhone } from '../../common/phone.util';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { OTP_MESSAGES, OtpService } from './otp.service';

export const BCRYPT_ROUNDS = 12;
export const PHONE_TAKEN_MESSAGE = 'Ce numéro est déjà associé à un compte. Connectez-vous.';
export const ALREADY_VERIFIED_MESSAGE = 'Ce numéro est déjà vérifié. Connectez-vous.';
export const RESEND_MESSAGE = 'Si ce numéro attend une vérification, un nouveau code vient d’être envoyé.';

export interface RegisterResult {
  message: string;
  telephone: string;
  telephoneMasque: string;
}

export interface SessionResult {
  accessToken: string;
  user: { id: string; prenom: string; nom: string; ville: string; role: Role };
}

export interface JwtPayload {
  sub: string;
  role: Role;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly otp: OtpService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * US-01 — Inscription d'un vendeur.
   * - numéro normalisé sur 9 chiffres = identifiant ;
   * - numéro déjà vérifié (actif ou suspendu) → 409 ;
   * - compte jamais vérifié → mis à jour et nouveau code envoyé ;
   * - le compte reste EN_ATTENTE_OTP jusqu'à la vérification (US-02).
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
      message: `Compte créé. Un code de vérification a été envoyé au ${maskPhone(telephone)}.`,
      telephone,
      telephoneMasque: maskPhone(telephone),
    };
  }

  /** US-02 — Vérification du code reçu par SMS : active le compte et ouvre une session (JWT 24 h). */
  async verifyOtp(dto: VerifyOtpDto): Promise<SessionResult> {
    const telephone = normalizePhone(dto.telephone)!;
    const user = await this.users.findByPhone(telephone);
    // Numéro inconnu : même réponse qu'un code expiré, pour ne pas révéler quels numéros sont inscrits.
    if (!user) throw new BadRequestException(OTP_MESSAGES.expire);
    if (user.statut !== UserStatut.EN_ATTENTE_OTP) throw new ConflictException(ALREADY_VERIFIED_MESSAGE);

    await this.otp.verify(telephone, dto.code);
    await this.users.updateStatut(user.id, UserStatut.ACTIF);
    return this.session({ ...user, statut: UserStatut.ACTIF });
  }

  /** US-02 — Nouveau code (l'ancien est invalidé). Réponse identique que le numéro soit inscrit ou non. */
  async resendOtp(telephoneInput: string): Promise<{ message: string; telephoneMasque: string }> {
    const telephone = normalizePhone(telephoneInput)!;
    const user = await this.users.findByPhone(telephone);
    if (user?.statut === UserStatut.EN_ATTENTE_OTP) await this.otp.send(telephone, true);
    return { message: RESEND_MESSAGE, telephoneMasque: maskPhone(telephone) };
  }

  private session(user: User): SessionResult {
    const payload: JwtPayload = { sub: user.id, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      user: { id: user.id, prenom: user.prenom, nom: user.nom, ville: user.ville, role: user.role },
    };
  }
}

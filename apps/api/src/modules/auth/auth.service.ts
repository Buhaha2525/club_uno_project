import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AUTH_MESSAGES, JwtPayload } from '../../common/auth/auth-user';
import { Role, UserStatut } from '../../common/enums';
import { maskPhone, normalizePhone } from '../../common/phone.util';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { OTP_MESSAGES, OtpService } from './otp.service';

export const BCRYPT_ROUNDS = 12;

/** Comparé quand le numéro est inconnu : la durée de réponse ne révèle pas si un numéro est inscrit. */
const DUMMY_HASH = bcrypt.hashSync('compte-inexistant', BCRYPT_ROUNDS);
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

export const BAD_CREDENTIALS_MESSAGE = 'Numéro ou mot de passe incorrect';
export const OTP_REQUIRED_MESSAGE =
  'Votre numéro n’est pas encore vérifié : un code vient de vous être envoyé par SMS.';

export interface MeResult {
  id: string;
  prenom: string;
  nom: string;
  ville: string;
  email: string | null;
  role: Role;
  telephoneMasque: string;
  membreDepuis: Date;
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

  /**
   * US-03 — Connexion par numéro + mot de passe.
   * Le mot de passe est vérifié avant tout le reste : un mauvais mot de passe ne révèle jamais
   * si le compte existe, est suspendu ou n'est pas vérifié.
   */
  async login(dto: LoginDto): Promise<SessionResult> {
    const telephone = normalizePhone(dto.telephone)!;
    const user = await this.users.findByPhoneWithPassword(telephone);
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException({ code: 'BAD_CREDENTIALS', message: BAD_CREDENTIALS_MESSAGE });

    if (user.statut === UserStatut.SUSPENDU)
      throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: AUTH_MESSAGES.suspended });

    if (user.statut === UserStatut.EN_ATTENTE_OTP) {
      try {
        await this.otp.send(telephone, true);
      } catch (e) {
        // Code envoyé il y a moins de 45 s ou limite horaire atteinte : le dernier code reçu reste valable.
        if (!(e instanceof HttpException && e.getStatus() === HttpStatus.TOO_MANY_REQUESTS)) throw e;
      }
      throw new ForbiddenException({
        code: 'OTP_REQUIRED',
        message: OTP_REQUIRED_MESSAGE,
        telephone,
        telephoneMasque: maskPhone(telephone),
      });
    }

    return this.session(user);
  }

  /** US-03 — Profil de l'utilisateur connecté. */
  async me(userId: string): Promise<MeResult> {
    const u = await this.users.findById(userId);
    if (!u) throw new NotFoundException();
    return {
      id: u.id,
      prenom: u.prenom,
      nom: u.nom,
      ville: u.ville,
      email: u.email,
      role: u.role,
      telephoneMasque: maskPhone(u.telephone),
      membreDepuis: u.createdAt,
    };
  }

  private session(user: User): SessionResult {
    const payload: JwtPayload = { sub: user.id, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      user: { id: user.id, prenom: user.prenom, nom: user.nom, ville: user.ville, role: user.role },
    };
  }
}

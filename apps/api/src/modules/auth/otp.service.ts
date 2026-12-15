import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { MoreThan, Repository } from 'typeorm';
import { Clock, CLOCK } from '../../common/clock';
import { SmsService } from '../notifications/sms.service';
import { OtpCode } from './otp-code.entity';

export const OTP = {
  /** Durée de validité d'un code */
  TTL_MS: 5 * 60_000,
  /** Essais autorisés par code */
  MAX_ESSAIS: 5,
  /** Codes envoyés au maximum par numéro et par heure (chaque SMS coûte de l'argent) */
  MAX_ENVOIS_PAR_HEURE: 5,
  /** Délai minimum entre deux demandes de renvoi (aligné sur le compte à rebours du site) */
  DELAI_RENVOI_S: 45,
  BCRYPT_ROUNDS: 10,
};

export const OTP_MESSAGES = {
  expire: 'Code expiré. Demandez un nouveau code.',
  tropEssais: 'Trop d’essais incorrects. Demandez un nouveau code.',
  tropEnvois: 'Trop de codes demandés pour ce numéro. Réessayez dans une heure.',
  echecSms: 'L’envoi du SMS a échoué. Réessayez dans quelques instants.',
  incorrect: (restants: number) =>
    restants > 0
      ? `Code incorrect — ${restants} essai${restants > 1 ? 's' : ''} restant${restants > 1 ? 's' : ''}`
      : 'Code incorrect. Nombre d’essais atteint : demandez un nouveau code.',
};

export const smsText = (code: string) =>
  `SecondTech Sn : votre code de vérification est ${code}. Il expire dans 5 minutes.`;

const tooMany = (message: string, retryAfterSeconds: number) =>
  new HttpException({ statusCode: 429, message, retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);

@Injectable()
export class OtpService {
  constructor(
    @InjectRepository(OtpCode) private readonly repo: Repository<OtpCode>,
    private readonly sms: SmsService,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  /**
   * Génère un nouveau code, invalide les précédents et l'envoie par SMS.
   * @param respectCooldown impose le délai de 45 s entre deux renvois (bouton « Renvoyer »)
   */
  async send(telephone: string, respectCooldown = false): Promise<void> {
    const now = this.now();
    const lastHour = await this.repo.find({
      where: { telephone, createdAt: MoreThan(new Date(now.getTime() - 3_600_000)) },
      order: { createdAt: 'DESC' },
    });

    if (lastHour.length >= OTP.MAX_ENVOIS_PAR_HEURE) {
      const oldest = lastHour[lastHour.length - 1].createdAt.getTime();
      throw tooMany(OTP_MESSAGES.tropEnvois, Math.ceil((oldest + 3_600_000 - now.getTime()) / 1000));
    }
    if (respectCooldown && lastHour[0]) {
      const wait = Math.ceil((lastHour[0].createdAt.getTime() + OTP.DELAI_RENVOI_S * 1000 - now.getTime()) / 1000);
      if (wait > 0) throw tooMany(`Patientez ${wait} s avant de demander un nouveau code.`, wait);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.repo.update({ telephone, utilise: false }, { utilise: true });
    const saved = await this.repo.save(
      this.repo.create({
        telephone,
        codeHash: await bcrypt.hash(code, OTP.BCRYPT_ROUNDS),
        expireLe: new Date(now.getTime() + OTP.TTL_MS),
        createdAt: now,
      }),
    );

    try {
      await this.sms.send(telephone, smsText(code));
    } catch {
      // Le code n'a pas été reçu : on l'invalide, mais la tentative compte dans la limite horaire.
      await this.repo.update({ id: saved.id }, { utilise: true });
      throw new ServiceUnavailableException(OTP_MESSAGES.echecSms);
    }
  }

  /** Vérifie le dernier code envoyé au numéro. Lève une 400 explicite sinon. */
  async verify(telephone: string, code: string): Promise<void> {
    const otp = await this.repo.findOne({ where: { telephone, utilise: false }, order: { createdAt: 'DESC' } });
    if (!otp || otp.expireLe.getTime() <= this.now().getTime()) throw new BadRequestException(OTP_MESSAGES.expire);
    if (otp.essais >= OTP.MAX_ESSAIS) throw new BadRequestException(OTP_MESSAGES.tropEssais);

    if (!(await bcrypt.compare(code, otp.codeHash))) {
      // Incrément atomique : deux essais simultanés ne peuvent pas dépasser la limite.
      const rows: Array<{ essais: number }> = await this.repo.query(
        `UPDATE otp_codes SET essais = essais + 1 WHERE id = $1 AND essais < $2 RETURNING essais`,
        [otp.id, OTP.MAX_ESSAIS],
      );
      // Selon le pilote, query() renvoie les lignes ou [lignes, nombre] pour un UPDATE … RETURNING.
      const list = (Array.isArray(rows[0]) ? rows[0] : rows) as Array<{ essais: number }>;
      if (!list.length) throw new BadRequestException(OTP_MESSAGES.tropEssais);
      throw new BadRequestException(OTP_MESSAGES.incorrect(OTP.MAX_ESSAIS - list[0].essais));
    }

    const res = await this.repo.update({ id: otp.id, utilise: false }, { utilise: true });
    if (!res.affected) throw new BadRequestException(OTP_MESSAGES.expire);
  }
}

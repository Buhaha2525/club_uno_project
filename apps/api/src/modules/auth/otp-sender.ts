import { Injectable, Logger } from '@nestjs/common';
import { maskPhone } from '../../common/phone.util';

/**
 * Point d'extension pour l'envoi du code de vérification.
 * US-01 se contente de déclencher l'envoi ; la génération, le stockage haché,
 * l'expiration et l'envoi réel par SMS sont implémentés dans US-02.
 */
export abstract class OtpSender {
  abstract send(telephone: string): Promise<void>;
}

/** Implémentation provisoire (dev / tests) : trace l'appel dans les logs, n'envoie rien. */
@Injectable()
export class LoggingOtpSender extends OtpSender {
  private readonly logger = new Logger('OtpSender');

  async send(telephone: string): Promise<void> {
    this.logger.log(`Envoi d'un code de vérification demandé pour ${maskPhone(telephone)} (implémentation : US-02)`);
  }
}

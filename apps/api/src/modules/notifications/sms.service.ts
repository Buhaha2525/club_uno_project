import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { maskPhone, toE164 } from '../../common/phone.util';
import { ConsoleSmsProvider } from './sms/console.provider';
import { InfobipSmsProvider } from './sms/infobip.provider';
import { OrangeSmsProvider } from './sms/orange.provider';
import { SmsProvider } from './sms/sms-provider';
import { TwilioSmsProvider } from './sms/twilio.provider';

export function createSmsProvider(cfg: AppConfig['sms']): SmsProvider {
  switch (cfg.provider) {
    case 'twilio':
      return new TwilioSmsProvider(cfg.twilio);
    case 'infobip':
      return new InfobipSmsProvider(cfg.infobip, cfg.sender);
    case 'orange':
      return new OrangeSmsProvider(cfg.orange, cfg.sender);
    default:
      return new ConsoleSmsProvider();
  }
}

/** Envoi de SMS vers un numéro sénégalais (9 chiffres). Fournisseur choisi par SMS_PROVIDER. */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly provider: SmsProvider;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.provider = createSmsProvider(config.sms);
  }

  async send(phone9: string, text: string): Promise<void> {
    try {
      await this.provider.send(toE164(phone9), text);
    } catch (e) {
      // Le numéro est masqué dans les logs ; le détail technique reste pour le diagnostic.
      this.logger.error(`SMS non envoyé à ${maskPhone(phone9)} — ${(e as Error).message}`);
      throw e;
    }
  }
}

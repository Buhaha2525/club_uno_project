import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { BrevoMailProvider, ConsoleMailProvider, MailProvider } from './mail/mail-provider';
import { Email } from './messages';

/** « SecondTech Sn <notifications@secondtech.sn> » → { name, email } */
export function parseFrom(from: string): { name: string; email: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1].trim() || m[2], email: m[2].trim() } : { name: from.trim(), email: from.trim() };
}

export function createMailProvider(cfg: AppConfig['mail']): MailProvider {
  return cfg.provider === 'brevo' ? new BrevoMailProvider(cfg.brevoApiKey!) : new ConsoleMailProvider();
}

/** Envoi d'emails transactionnels (US-21). Fournisseur choisi par MAIL_PROVIDER. */
@Injectable()
export class MailService {
  private readonly provider: MailProvider;
  private readonly from: { name: string; email: string };

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.provider = createMailProvider(config.mail);
    this.from = parseFrom(config.mail.from);
  }

  send(email: Email): Promise<void> {
    return this.provider.send(email, this.from);
  }
}

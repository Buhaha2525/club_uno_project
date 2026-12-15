import { Logger } from '@nestjs/common';
import { SmsProvider } from './sms-provider';

/** Développement uniquement : affiche le SMS (et donc le code) dans les logs de l'API. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  private readonly logger = new Logger('SMS');

  async send(to: string, text: string): Promise<void> {
    this.logger.log(`[DEV] SMS vers ${to} : ${text}`);
  }
}

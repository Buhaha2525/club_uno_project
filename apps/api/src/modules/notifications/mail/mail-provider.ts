import { Logger } from '@nestjs/common';
import { Email } from '../messages';

/** Un fournisseur d'envoi d'emails transactionnels. */
export interface MailProvider {
  readonly name: string;
  send(email: Email, from: { name: string; email: string }): Promise<void>;
}

/** Développement : l'email s'affiche dans les logs de l'API, rien n'est envoyé. */
export class ConsoleMailProvider implements MailProvider {
  readonly name = 'console';
  private readonly logger = new Logger('Mail');

  async send(email: Email): Promise<void> {
    this.logger.log(`[DEV] Email vers ${email.to} — ${email.sujet}\n${email.texte}`);
  }
}

/**
 * Brevo, API transactionnelle (choix de la carte T-04 : 300 emails/jour gratuits).
 * https://developers.brevo.com/reference/sendtransacemail
 */
export class BrevoMailProvider implements MailProvider {
  readonly name = 'brevo';

  constructor(
    private readonly apiKey: string,
    private readonly http: typeof fetch = (...a) => fetch(...a),
  ) {}

  async send(email: Email, from: { name: string; email: string }): Promise<void> {
    const res = await this.http('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: from,
        to: [{ email: email.to }],
        subject: email.sujet,
        textContent: email.texte,
        htmlContent: email.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Échec d'envoi email via brevo : HTTP ${res.status} ${body.slice(0, 200)}`);
    }
  }
}

import { failure, SmsProvider } from './sms-provider';

/**
 * Orange Developer — API « SMS » (offre Sénégal), OAuth2 client_credentials.
 * Le jeton d'accès est mis en cache jusqu'à 1 minute avant son expiration.
 */
export class OrangeSmsProvider implements SmsProvider {
  readonly name = 'orange';
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly cfg: { clientId?: string; clientSecret?: string; senderAddress?: string },
    private readonly sender: string,
    private readonly now: () => number = Date.now,
  ) {}

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > this.now()) return this.token.value;
    const basic = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
    const res = await fetch('https://api.orange.com/oauth/v3/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw await failure(`${this.name} (OAuth)`, res);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: this.now() + (json.expires_in - 60) * 1000 };
    return this.token.value;
  }

  async send(to: string, text: string): Promise<void> {
    const sender = this.cfg.senderAddress!;
    const res = await fetch(`https://api.orange.com/smsmessaging/v1/outbound/${encodeURIComponent(sender)}/requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outboundSMSMessageRequest: {
          address: `tel:${to}`,
          senderAddress: sender,
          senderName: this.sender,
          outboundSMSTextMessage: { message: text },
        },
      }),
    });
    if (!res.ok) throw await failure(this.name, res);
  }
}

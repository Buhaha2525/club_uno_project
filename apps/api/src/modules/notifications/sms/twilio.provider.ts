import { failure, SmsProvider } from './sms-provider';

export class TwilioSmsProvider implements SmsProvider {
  readonly name = 'twilio';

  constructor(private readonly cfg: { accountSid?: string; authToken?: string; from?: string }) {}

  async send(to: string, text: string): Promise<void> {
    const sid = this.cfg.accountSid!;
    const auth = Buffer.from(`${sid}:${this.cfg.authToken}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: this.cfg.from!, Body: text }),
    });
    if (!res.ok) throw await failure(this.name, res);
  }
}

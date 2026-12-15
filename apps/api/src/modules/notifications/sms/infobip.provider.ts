import { failure, SmsProvider } from './sms-provider';

export class InfobipSmsProvider implements SmsProvider {
  readonly name = 'infobip';

  constructor(
    private readonly cfg: { baseUrl?: string; apiKey?: string },
    private readonly sender: string,
  ) {}

  async send(to: string, text: string): Promise<void> {
    const res = await fetch(`${this.cfg.baseUrl!.replace(/\/$/, '')}/sms/2/text/advanced`, {
      method: 'POST',
      headers: {
        Authorization: `App ${this.cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ messages: [{ from: this.sender, destinations: [{ to: to.replace('+', '') }], text }] }),
    });
    if (!res.ok) throw await failure(this.name, res);
  }
}

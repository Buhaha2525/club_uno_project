import { Logger } from '@nestjs/common';
import { BrevoMailProvider, ConsoleMailProvider } from './mail/mail-provider';
import { createMailProvider, MailService, parseFrom } from './mail.service';

const EMAIL = { to: 'moussa@exemple.sn', sujet: 'Sujet', texte: 'Bonjour', html: '<p>Bonjour</p>' };
const FROM = { name: 'SecondTech Sn', email: 'notifications@secondtech.sn' };

describe('Emails (US-21)', () => {
  it('expéditeur « Nom <adresse> »', () => {
    expect(parseFrom('"SecondTech Sn" <notifications@secondtech.sn>')).toEqual(FROM);
    expect(parseFrom('SecondTech Sn <notifications@secondtech.sn>')).toEqual(FROM);
    expect(parseFrom('notifications@secondtech.sn')).toEqual({ name: FROM.email, email: FROM.email });
  });

  it('fournisseur selon MAIL_PROVIDER', () => {
    expect(createMailProvider({ provider: 'console', from: '' })).toBeInstanceOf(ConsoleMailProvider);
    expect(createMailProvider({ provider: 'brevo', from: '', brevoApiKey: 'k' })).toBeInstanceOf(BrevoMailProvider);
  });

  it('console : affiché dans les logs', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await new MailService({ mail: { provider: 'console', from: 'SecondTech Sn <n@s.sn>' } } as never).send(EMAIL);
    expect(log.mock.calls[0][0]).toContain('Email vers moussa@exemple.sn — Sujet');
    log.mockRestore();
  });

  it('Brevo : appel de l’API transactionnelle ; erreur claire si refus', async () => {
    const http = jest.fn(async () => new Response('{}', { status: 201 }));
    await new BrevoMailProvider('cle', http as never).send(EMAIL, FROM);
    expect(http).toHaveBeenCalledWith('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': 'cle', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: FROM,
        to: [{ email: 'moussa@exemple.sn' }],
        subject: 'Sujet',
        textContent: 'Bonjour',
        htmlContent: '<p>Bonjour</p>',
      }),
    });
    http.mockResolvedValueOnce(new Response('{"message":"Key not found"}', { status: 401 }));
    await expect(new BrevoMailProvider('mauvaise', http as never).send(EMAIL, FROM)).rejects.toThrow(
      'HTTP 401 {"message":"Key not found"}',
    );
  });
});

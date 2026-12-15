import { createSmsProvider } from '../sms.service';
import { InfobipSmsProvider } from './infobip.provider';
import { OrangeSmsProvider } from './orange.provider';
import { SmsDeliveryError } from './sms-provider';
import { TwilioSmsProvider } from './twilio.provider';

const ok = (body: object = {}) => new Response(JSON.stringify(body), { status: 200 });
let fetchMock: jest.SpyInstance;

beforeEach(() => (fetchMock = jest.spyOn(globalThis, 'fetch')));
afterEach(() => fetchMock.mockRestore());

describe('TwilioSmsProvider', () => {
  const p = new TwilioSmsProvider({ accountSid: 'AC1', authToken: 'tok', from: '+15550001' });

  it('envoie le SMS avec authentification Basic', async () => {
    fetchMock.mockResolvedValue(ok());
    await p.send('+221771234567', 'Bonjour');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('AC1:tok').toString('base64')}`);
    expect(String(init.body)).toBe('To=%2B221771234567&From=%2B15550001&Body=Bonjour');
  });

  it('lève une SmsDeliveryError si Twilio répond en erreur', async () => {
    fetchMock.mockResolvedValue(new Response('{"message":"invalid"}', { status: 400 }));
    await expect(p.send('+221771234567', 'x')).rejects.toBeInstanceOf(SmsDeliveryError);
  });
});

describe('InfobipSmsProvider', () => {
  it('appelle l’API advanced avec le nom d’expéditeur', async () => {
    fetchMock.mockResolvedValue(ok());
    await new InfobipSmsProvider({ baseUrl: 'https://xyz.api.infobip.com/', apiKey: 'K' }, 'SecondTech').send(
      '+221771234567',
      'Salut',
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://xyz.api.infobip.com/sms/2/text/advanced');
    expect(init.headers.Authorization).toBe('App K');
    expect(JSON.parse(init.body)).toEqual({
      messages: [{ from: 'SecondTech', destinations: [{ to: '221771234567' }], text: 'Salut' }],
    });
  });
});

describe('OrangeSmsProvider', () => {
  const cfg = { clientId: 'id', clientSecret: 'secret', senderAddress: 'tel:+2210000' };

  it('obtient un jeton OAuth puis envoie le SMS', async () => {
    fetchMock.mockResolvedValueOnce(ok({ access_token: 'T1', expires_in: 3600 })).mockResolvedValueOnce(ok());
    await new OrangeSmsProvider(cfg, 'SecondTech').send('+221771234567', 'Code');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.orange.com/oauth/v3/token');
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://api.orange.com/smsmessaging/v1/outbound/tel%3A%2B2210000/requests');
    expect(init.headers.Authorization).toBe('Bearer T1');
    expect(JSON.parse(init.body).outboundSMSMessageRequest).toMatchObject({
      address: 'tel:+221771234567',
      outboundSMSTextMessage: { message: 'Code' },
    });
  });

  it('réutilise le jeton tant qu’il est valide', async () => {
    fetchMock.mockResolvedValueOnce(ok({ access_token: 'T1', expires_in: 3600 })).mockResolvedValue(ok());
    const p = new OrangeSmsProvider(cfg, 'SecondTech');
    await p.send('+221771234567', 'a');
    await p.send('+221771234567', 'b');
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('oauth'))).toHaveLength(1);
  });

  it('redemande un jeton après expiration', async () => {
    let now = 0;
    fetchMock.mockImplementation(async (url) =>
      String(url).includes('oauth') ? ok({ access_token: 'T', expires_in: 120 }) : ok(),
    );
    const p = new OrangeSmsProvider(cfg, 'SecondTech', () => now);
    await p.send('+221771234567', 'a');
    now = 61_000;
    await p.send('+221771234567', 'b');
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('oauth'))).toHaveLength(2);
  });

  it('signale un échec OAuth', async () => {
    fetchMock.mockResolvedValue(new Response('unauthorized', { status: 401 }));
    await expect(new OrangeSmsProvider(cfg, 'x').send('+221771234567', 'a')).rejects.toThrow(/OAuth/);
  });
});

describe('createSmsProvider', () => {
  it.each(['twilio', 'infobip', 'orange', 'console'] as const)('crée le fournisseur %s', (provider) => {
    const p = createSmsProvider({ provider, sender: 'S', twilio: {}, infobip: {}, orange: {} });
    expect(p.name).toBe(provider);
  });
});

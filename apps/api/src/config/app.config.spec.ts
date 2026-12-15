import { loadConfig } from './app.config';

describe('loadConfig', () => {
  it('utilise des valeurs par défaut en développement', () => {
    const c = loadConfig({});
    expect(c.sms.provider).toBe('console');
    expect(c.jwt.expiresIn).toBe('24h');
    expect(c.authRateLimitPerMinute).toBe(20);
  });

  it('refuse de démarrer en production sans JWT_SECRET solide', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'production', SMS_PROVIDER: 'infobip', INFOBIP_BASE_URL: 'x', INFOBIP_API_KEY: 'y' }),
    ).toThrow(/JWT_SECRET/);
  });

  it('interdit le fournisseur console en production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40) })).toThrow(/console est interdit/);
  });

  it.each([
    ['twilio', 'TWILIO_ACCOUNT_SID'],
    ['infobip', 'INFOBIP_API_KEY'],
    ['orange', 'ORANGE_CLIENT_SECRET'],
  ])('exige les identifiants du fournisseur %s', (provider, key) => {
    expect(() => loadConfig({ SMS_PROVIDER: provider })).toThrow(new RegExp(key));
  });

  it('refuse un fournisseur inconnu', () => {
    expect(() => loadConfig({ SMS_PROVIDER: 'pigeon' })).toThrow(/SMS_PROVIDER/);
  });
});

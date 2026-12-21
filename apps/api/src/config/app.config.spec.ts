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

describe('loadConfig — stockage des photos (US-06)', () => {
  it('stocke en local par défaut, avec l’URL publique de l’API', () => {
    const c = loadConfig({ PORT: '4000' });
    expect(c.photos).toMatchObject({ storage: 'local', dir: 'uploads', publicUrl: 'http://localhost:4000' });
    expect(loadConfig({ API_PUBLIC_URL: 'https://api.secondtech.sn/' }).photos.publicUrl).toBe(
      'https://api.secondtech.sn',
    );
  });

  it('refuse le stockage local en production et exige les clés Cloudinary', () => {
    const prod = {
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(40),
      SMS_PROVIDER: 'infobip',
      INFOBIP_BASE_URL: 'a',
      INFOBIP_API_KEY: 'b',
    };
    expect(() => loadConfig(prod)).toThrow(/PHOTO_STORAGE=local est interdit en production/);
    expect(() => loadConfig({ PHOTO_STORAGE: 'cloudinary' })).toThrow(/CLOUDINARY_API_SECRET est obligatoire/);
    const c = loadConfig({
      PHOTO_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'k',
      CLOUDINARY_API_SECRET: 's',
      CLOUDINARY_FOLDER: '/secondtech/annonces/',
    });
    expect(c.photos.cloudinary).toEqual({
      cloudName: 'demo',
      apiKey: 'k',
      apiSecret: 's',
      folder: 'secondtech/annonces',
    });
    expect(() => loadConfig({ PHOTO_STORAGE: 's3' })).toThrow(/PHOTO_STORAGE doit valoir/);
  });

  it('adresse publique du site (US-15) : WEB_PUBLIC_URL, sinon CORS_ORIGIN ; obligatoire en production', () => {
    expect(loadConfig({ WEB_PUBLIC_URL: 'https://secondtech.sn/' }).webPublicUrl).toBe('https://secondtech.sn');
    expect(loadConfig({ CORS_ORIGIN: 'https://a.sn,https://b.sn' }).webPublicUrl).toBe('https://a.sn');
    expect(loadConfig({}).webPublicUrl).toBe('http://localhost:5173');
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/WEB_PUBLIC_URL est obligatoire en production/);
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/API_PUBLIC_URL est obligatoire en production/);
  });

  it('emails (US-21) : console par défaut, Brevo avec sa clé, console interdit en production', () => {
    expect(loadConfig({}).mail).toEqual({
      provider: 'console',
      from: 'SecondTech Sn <notifications@secondtech.sn>',
      brevoApiKey: undefined,
    });
    expect(loadConfig({ MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'k', MAIL_FROM: 'X <x@y.sn>' }).mail).toEqual({
      provider: 'brevo',
      from: 'X <x@y.sn>',
      brevoApiKey: 'k',
    });
    expect(() => loadConfig({ MAIL_PROVIDER: 'brevo' })).toThrow(/BREVO_API_KEY est obligatoire/);
    expect(() => loadConfig({ MAIL_PROVIDER: 'sendgrid' })).toThrow(/MAIL_PROVIDER inconnu/);
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/MAIL_PROVIDER=console est réservé au développement/);
  });
});

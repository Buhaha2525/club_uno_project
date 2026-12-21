export type SmsProviderName = 'console' | 'twilio' | 'infobip' | 'orange';
export type PhotoStorageName = 'local' | 'cloudinary';
export type MailProviderName = 'console' | 'brevo';

export interface AppConfig {
  production: boolean;
  jwt: { secret: string; expiresIn: string };
  sms: {
    provider: SmsProviderName;
    sender: string;
    twilio: { accountSid?: string; authToken?: string; from?: string };
    infobip: { baseUrl?: string; apiKey?: string };
    orange: { clientId?: string; clientSecret?: string; senderAddress?: string };
  };
  /** Emails transactionnels (US-21) */
  mail: { provider: MailProviderName; from: string; brevoApiKey?: string };
  photos: {
    storage: PhotoStorageName;
    /** Dossier des photos en stockage local (développement) */
    dir: string;
    /** Adresse publique de l'API, utilisée pour les URL des photos locales */
    publicUrl: string;
    cloudinary: { cloudName: string; apiKey: string; apiSecret: string; folder: string };
  };
  /** Requêtes par minute et par adresse IP sur /auth/* */
  authRateLimitPerMinute: number;
  /** Adresse publique du site (liens dans les messages WhatsApp, US-15) */
  webPublicUrl: string;
}

const PROVIDERS: SmsProviderName[] = ['console', 'twilio', 'infobip', 'orange'];

/**
 * Lit et valide la configuration. En production, refuse de démarrer
 * si un secret manque plutôt que de tourner avec une valeur par défaut.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const production = env.NODE_ENV === 'production';
  const provider = (env.SMS_PROVIDER ?? 'console') as SmsProviderName;
  const errors: string[] = [];

  if (!PROVIDERS.includes(provider)) errors.push(`SMS_PROVIDER doit valoir ${PROVIDERS.join(', ')}`);
  if (production && (!env.JWT_SECRET || env.JWT_SECRET.length < 32))
    errors.push('JWT_SECRET doit contenir au moins 32 caractères en production');
  if (production && provider === 'console') errors.push('SMS_PROVIDER=console est interdit en production');

  const need = (keys: string[]) =>
    keys.filter((k) => !env[k]).forEach((k) => errors.push(`${k} est obligatoire avec SMS_PROVIDER=${provider}`));
  if (provider === 'twilio') need(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM']);
  if (provider === 'infobip') need(['INFOBIP_BASE_URL', 'INFOBIP_API_KEY']);
  if (provider === 'orange') need(['ORANGE_CLIENT_ID', 'ORANGE_CLIENT_SECRET', 'ORANGE_SENDER_ADDRESS']);

  const storage = (env.PHOTO_STORAGE ?? 'local') as PhotoStorageName;
  if (!['local', 'cloudinary'].includes(storage)) errors.push('PHOTO_STORAGE doit valoir local ou cloudinary');
  if (storage === 'cloudinary')
    ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
      .filter((k) => !env[k])
      .forEach((k) => errors.push(`${k} est obligatoire avec PHOTO_STORAGE=cloudinary`));
  if (production && storage === 'local')
    errors.push('PHOTO_STORAGE=local est interdit en production (disque du serveur non persistant)');
  if (production && !env.API_PUBLIC_URL)
    errors.push('API_PUBLIC_URL est obligatoire en production (liens de partage avec aperçu, US-16)');
  const mailProvider = (env.MAIL_PROVIDER ?? 'console') as MailProviderName;
  if (!['console', 'brevo'].includes(mailProvider))
    errors.push(`MAIL_PROVIDER inconnu : « ${mailProvider} » (console ou brevo)`);
  if (mailProvider === 'brevo' && !env.BREVO_API_KEY)
    errors.push('BREVO_API_KEY est obligatoire avec MAIL_PROVIDER=brevo');
  if (production && mailProvider === 'console')
    errors.push('MAIL_PROVIDER=console est réservé au développement : choisissez brevo en production');

  if (production && !env.WEB_PUBLIC_URL)
    errors.push('WEB_PUBLIC_URL est obligatoire en production (lien de l’annonce dans le message WhatsApp)');

  if (errors.length) throw new Error(`Configuration invalide :\n- ${errors.join('\n- ')}`);

  return {
    production,
    jwt: { secret: env.JWT_SECRET ?? 'dev-secret-a-changer-en-production', expiresIn: env.JWT_EXPIRES_IN ?? '24h' },
    sms: {
      provider,
      sender: env.SMS_SENDER ?? 'SecondTech',
      twilio: { accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_FROM },
      infobip: { baseUrl: env.INFOBIP_BASE_URL, apiKey: env.INFOBIP_API_KEY },
      orange: {
        clientId: env.ORANGE_CLIENT_ID,
        clientSecret: env.ORANGE_CLIENT_SECRET,
        senderAddress: env.ORANGE_SENDER_ADDRESS,
      },
    },
    mail: {
      provider: mailProvider,
      from: env.MAIL_FROM ?? 'SecondTech Sn <notifications@secondtech.sn>',
      brevoApiKey: env.BREVO_API_KEY,
    },
    photos: {
      storage,
      dir: env.UPLOAD_DIR ?? 'uploads',
      publicUrl: (env.API_PUBLIC_URL ?? `http://localhost:${env.PORT ?? 3000}`).replace(/\/$/, ''),
      cloudinary: {
        cloudName: env.CLOUDINARY_CLOUD_NAME ?? '',
        apiKey: env.CLOUDINARY_API_KEY ?? '',
        apiSecret: env.CLOUDINARY_API_SECRET ?? '',
        /** Dossier racine des photos d'annonces ; chaque vendeur a son sous-dossier */
        folder: (env.CLOUDINARY_FOLDER ?? 'secondtech/annonces').replace(/^\/+|\/+$/g, ''),
      },
    },
    authRateLimitPerMinute: Number(env.AUTH_RATE_LIMIT_PER_MINUTE ?? 20),
    webPublicUrl: (env.WEB_PUBLIC_URL ?? (env.CORS_ORIGIN ?? 'http://localhost:5173').split(',')[0]).replace(/\/$/, ''),
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');

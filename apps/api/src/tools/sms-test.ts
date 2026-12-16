/**
 * Test d'envoi d'un vrai SMS avec le fournisseur configuré (carte T-04).
 *
 *   SMS_PROVIDER=orange ORANGE_CLIENT_ID=… ORANGE_CLIENT_SECRET=… ORANGE_SENDER_ADDRESS=tel:+2210000 \
 *     npm run sms:test -w apps/api -- 77 123 45 67
 *
 * Affiche le temps de réponse de l'API du fournisseur. Notez l'heure de réception sur le téléphone :
 * le délai total doit rester sous 30 s. À refaire sur un numéro de chaque opérateur (Orange, Yas/Free, Expresso).
 */
import { maskPhone, normalizePhone, toE164 } from '../common/phone.util';
import { loadConfig } from '../config/app.config';
import { createSmsProvider } from '../modules/notifications/sms.service';

const OPERATEURS: Record<string, string> = {
  '77': 'Orange',
  '78': 'Orange',
  '76': 'Yas (ex-Free)',
  '70': 'Expresso',
  '75': 'Promobile',
  '33': 'fixe',
};

export function operateur(phone9: string): string {
  return OPERATEURS[phone9.slice(0, 2)] ?? 'inconnu';
}

async function main() {
  const raw = process.argv.slice(2).join(' ');
  const phone = normalizePhone(raw);
  if (!phone) throw new Error(`Numéro invalide : « ${raw} ». Exemple : npm run sms:test -w apps/api -- 77 123 45 67`);

  const config = loadConfig(process.env);
  const provider = createSmsProvider(config.sms);
  if (provider.name === 'console') {
    process.stdout.write('! SMS_PROVIDER=console : le SMS s’affiche ci-dessous mais aucun envoi réel n’est fait.\n');
  }

  const heure = new Date().toLocaleTimeString('fr-FR', { timeZone: 'Africa/Dakar' });
  const texte = `${config.sms.sender} : SMS de test envoyé à ${heure} (heure de Dakar). Code fictif : 482913.`;
  const debut = Date.now();
  await provider.send(toE164(phone), texte);
  const ms = Date.now() - debut;

  process.stdout.write(
    [
      `✓ Accepté par ${provider.name} en ${ms} ms`,
      `  Destinataire : ${maskPhone(phone)} (${operateur(phone)})`,
      `  Expéditeur affiché attendu : ${config.sms.sender}`,
      `  Envoyé à ${heure} : notez l’heure de réception et l’expéditeur affiché sur le téléphone.`,
      '',
    ].join('\n'),
  );
}

if (require.main === module) {
  main().catch((e: Error) => {
    process.stderr.write(`✗ ${e.message}\n`);
    process.exit(1);
  });
}

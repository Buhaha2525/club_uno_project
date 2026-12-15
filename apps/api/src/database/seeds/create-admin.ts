/**
 * Crée un administrateur, ou promeut / réinitialise un compte existant :
 *   ADMIN_PHONE="77 000 00 00" ADMIN_PASSWORD="…" ADMIN_PRENOM="Awa" npm run seed:admin -w apps/api
 */
import dataSource from '../data-source';
import { seedAdmin } from './admin.seed';

async function main() {
  if (!process.env.ADMIN_PHONE) throw new Error('ADMIN_PHONE manquant ou invalide (numéro sénégalais)');
  await dataSource.initialize();
  try {
    const a = await seedAdmin(dataSource, process.env, { reset: true });
    if (a.statut !== 'ignore')
      process.stdout.write(`Administrateur ${a.statut === 'cree' ? 'créé' : 'mis à jour'} : ${a.telephone}\n`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e: Error) => {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
});

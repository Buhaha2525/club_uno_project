/**
 * Données initiales : npm run db:seed (après npm run db:migrate). Peut être relancé sans risque.
 *   - les 9 catégories V1 (créées ou remises à jour)
 *   - le compte administrateur initial (ADMIN_PHONE / ADMIN_PASSWORD), créé s'il n'existe pas
 */
import dataSource from '../data-source';
import { seedAdmin } from './admin.seed';
import { seedCategories } from './categories.seed';

const out = (line: string) => process.stdout.write(`${line}\n`);

async function main() {
  await dataSource.initialize();
  try {
    const c = await seedCategories(dataSource);
    out(`✓ Catégories : ${c.creees} créée(s), ${c.misesAJour} déjà présente(s)`);

    const a = await seedAdmin(dataSource, process.env);
    if (a.statut === 'ignore') out(`! Compte admin non créé : ${a.raison}`);
    else out(`✓ Administrateur ${a.telephone} : ${a.statut === 'cree' ? 'créé' : 'déjà présent'}`);
    if (a.statut === 'cree' && process.env.NODE_ENV === 'production') {
      out('! Production : retirez ADMIN_PASSWORD des variables d’environnement maintenant que le compte existe.');
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e: Error) => {
  process.stderr.write(`✗ ${e.message}\n`);
  process.exit(1);
});

/**
 * Applique les migrations en attente avec le code compilé (sans ts-node) :
 * utilisé par le conteneur Docker et en production — node dist/database/migrate.js
 */
import dataSource from './data-source';

async function main() {
  await dataSource.initialize();
  try {
    const done = await dataSource.runMigrations({ transaction: 'each' });
    process.stdout.write(
      done.length ? `✓ Migrations appliquées : ${done.map((m) => m.name).join(', ')}\n` : '✓ Base déjà à jour\n',
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e: Error) => {
  process.stderr.write(`✗ Migrations : ${e.message}\n`);
  process.exit(1);
});

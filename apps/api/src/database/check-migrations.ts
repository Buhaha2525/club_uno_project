/**
 * Vérifie que toutes les migrations sont réversibles : up → down (toutes, une par une) → up.
 * npm run migration:check (utilisé par la CI).
 */
import dataSource from './data-source';

async function main() {
  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
    const total = dataSource.migrations.length;
    for (let i = 0; i < total; i++) await dataSource.undoLastMigration();
    const restantes = await dataSource.query(`SELECT count(*)::int AS n FROM migrations`);
    if (restantes[0].n !== 0) throw new Error(`${restantes[0].n} migration(s) non annulée(s)`);
    const tables = await dataSource.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'migrations'`,
    );
    if (tables.length)
      throw new Error(`Tables restantes après down : ${tables.map((t: { table_name: string }) => t.table_name)}`);
    await dataSource.runMigrations();
    process.stdout.write(`✓ ${total} migrations : up → down → up OK\n`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e: Error) => {
  process.stderr.write(`✗ ${e.message}\n`);
  process.exit(1);
});

import { DataSource } from 'typeorm';
import { databaseOptions } from '../src/config/database';
import { resetSchema, TEST_DB_URL } from './app.factory';

/** Schéma de la base (T-05) : tables, extensions, index et règles métier portées par PostgreSQL. */
describe('Schéma de la base (e2e, T-05)', () => {
  let db: DataSource;
  let vendeur: string;
  let categorie: string;
  let seq = 0;

  const user = async (telephone: string) =>
    (
      await db.query(
        `INSERT INTO users (prenom, nom, telephone, password_hash, ville) VALUES ('Moussa', 'Diop', $1, 'x', 'Dakar') RETURNING id`,
        [telephone],
      )
    )[0].id as string;

  const annonce = async (over: Record<string, unknown> = {}) => {
    const v = {
      slug: `pc-${++seq}`,
      vendeur_id: vendeur,
      categorie_id: categorie,
      titre: 'HP EliteBook 840 G6',
      description: 'Très bon état, batterie neuve, chargeur fourni.',
      etat: 'BON_ETAT',
      prix: 185000,
      ville: 'Dakar',
      quartier: 'Plateau',
      telephone: '771234567',
      ...over,
    };
    const cols = Object.keys(v);
    const [row] = await db.query(
      `INSERT INTO annonces (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(v),
    );
    return row.id as string;
  };

  const photo = (annonceId: string, position: number, principale = false) =>
    db.query(
      `INSERT INTO photos (annonce_id, url, public_id, position, principale) VALUES ($1, 'https://x', 'p', $2, $3)`,
      [annonceId, position, principale],
    );

  const count = async (table: string) => (await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n as number;

  beforeAll(async () => {
    await resetSchema();
    db = await new DataSource(databaseOptions(TEST_DB_URL)).initialize();
  });
  afterAll(async () => db?.destroy());
  beforeEach(async () => {
    await db.query('TRUNCATE admin_logs, photos, annonces, categories, users, otp_codes CASCADE');
    vendeur = await user('771234567');
    categorie = (
      await db.query(
        `INSERT INTO categories (nom, slug, icone, ordre) VALUES ('Ordinateurs portables', 'ordinateurs-portables', 'laptop', 1) RETURNING id`,
      )
    )[0].id;
  });

  it('a les 7 tables du modèle (annonce_vues : US-19)', async () => {
    const rows = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'migrations' ORDER BY 1`,
    );
    expect(rows.map((r: { table_name: string }) => r.table_name)).toEqual([
      'admin_logs',
      'annonce_vues',
      'annonces',
      'categories',
      'otp_codes',
      'photos',
      'users',
    ]);
  });

  it('active pgcrypto, pg_trgm et unaccent', async () => {
    const rows = await db.query(`SELECT extname FROM pg_extension ORDER BY 1`);
    expect(rows.map((r: { extname: string }) => r.extname)).toEqual(
      expect.arrayContaining(['pg_trgm', 'pgcrypto', 'unaccent']),
    );
  });

  it('a les index du catalogue et de la recherche', async () => {
    const rows = await db.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN ('annonces', 'photos', 'admin_logs')`,
    );
    expect(rows.map((r: { indexname: string }) => r.indexname)).toEqual(
      expect.arrayContaining([
        'idx_annonces_statut_publiee',
        'idx_annonces_categorie',
        'idx_annonces_prix',
        'idx_annonces_ville',
        'idx_annonces_vendeur',
        'idx_annonces_created',
        'idx_annonces_recherche',
        'uq_photos_principale',
        'idx_admin_logs_created',
      ]),
    );
  });

  it('crée une annonce en attente avec les champs ajoutés au CDC', async () => {
    const id = await annonce({
      marque: 'HP',
      annee_achat: 2022,
      couleur: 'Gris',
      reference: '840-G6',
      whatsapp: '781234567',
    });
    const [a] = await db.query(`SELECT statut, vues, negociable, publiee_le FROM annonces WHERE id = $1`, [id]);
    expect(a).toEqual({ statut: 'EN_ATTENTE', vues: 0, negociable: false, publiee_le: null });
  });

  it.each([
    [{ prix: 0 }, 'ck_annonces_prix'],
    [{ prix: -5000 }, 'ck_annonces_prix'],
    [{ annee_achat: 1980 }, 'ck_annonces_annee_achat'],
    [{ telephone: '791234567' }, 'ck_annonces_telephone'],
    [{ statut: 'REJETEE' }, 'ck_annonces_motif_rejet'],
  ])('refuse une annonce invalide (%j)', async (over, constraint) => {
    await expect(annonce(over)).rejects.toThrow(constraint);
  });

  it('accepte une annonce rejetée avec son motif', async () => {
    await expect(annonce({ statut: 'REJETEE', motif_rejet: 'Photos floues' })).resolves.toBeDefined();
  });

  it('refuse deux annonces avec le même slug', async () => {
    await annonce({ slug: 'hp-elitebook' });
    await expect(annonce({ slug: 'hp-elitebook' })).rejects.toThrow('uq_annonces_slug');
  });

  it('limite à 6 photos et une seule principale', async () => {
    const id = await annonce();
    await photo(id, 0, true);
    for (let p = 1; p < 6; p++) await photo(id, p);
    await expect(photo(id, 6)).rejects.toThrow('ck_photos_position');
    await expect(photo(id, 3)).rejects.toThrow('uq_photos_position');
    await db.query(`DELETE FROM photos WHERE annonce_id = $1 AND position = 5`, [id]);
    await expect(photo(id, 5, true)).rejects.toThrow('uq_photos_principale');
    expect(await count('photos')).toBe(5);
  });

  it('supprimer un vendeur supprime ses annonces et leurs photos (CASCADE)', async () => {
    const id = await annonce();
    await photo(id, 0, true);
    await db.query(`DELETE FROM users WHERE id = $1`, [vendeur]);
    expect(await count('annonces')).toBe(0);
    expect(await count('photos')).toBe(0);
  });

  it('empêche de supprimer une catégorie qui a des annonces', async () => {
    await annonce();
    await expect(db.query(`DELETE FROM categories WHERE id = $1`, [categorie])).rejects.toThrow(
      'fk_annonces_categorie',
    );
  });

  it('garde le journal quand le compte admin est supprimé', async () => {
    const admin = await user('770000000');
    await db.query(
      `INSERT INTO admin_logs (admin_id, admin_nom, action, entite, entite_id, details) VALUES ($1, 'Awa Ndiaye', 'ANNONCE_REJETEE', 'ANNONCE', gen_random_uuid(), '{"motif":"Photos floues"}')`,
      [admin],
    );
    await db.query(`DELETE FROM users WHERE id = $1`, [admin]);
    const [log] = await db.query(`SELECT admin_id, admin_nom, details FROM admin_logs`);
    expect(log).toEqual({ admin_id: null, admin_nom: 'Awa Ndiaye', details: { motif: 'Photos floues' } });
  });

  it('recherche sans accents ni majuscules grâce à pg_trgm + unaccent', async () => {
    await annonce({ titre: 'Téléphone Samsung Galaxy A15', description: 'Écran intact, débloqué.' });
    await annonce({ titre: 'Imprimante Canon', description: 'Cartouches neuves.' });
    const found = await db.query(
      `SELECT titre FROM annonces WHERE immutable_unaccent(lower(titre || ' ' || description)) % immutable_unaccent(lower($1))
         OR immutable_unaccent(lower(titre || ' ' || description)) LIKE '%' || immutable_unaccent(lower($1)) || '%'`,
      ['telephone samsung'],
    );
    expect(found.map((r: { titre: string }) => r.titre)).toEqual(['Téléphone Samsung Galaxy A15']);
    await db.query('SET enable_seqscan = off');
    const plan = await db.query(
      `EXPLAIN SELECT id FROM annonces WHERE immutable_unaccent(lower(titre || ' ' || description)) LIKE '%samsung%'`,
    );
    await db.query('SET enable_seqscan = on');
    expect(JSON.stringify(plan)).toContain('idx_annonces_recherche');
  });
});

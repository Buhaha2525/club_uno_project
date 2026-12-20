import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Catalogue public (US-10) : GET /annonces, sans compte. Les annonces sont créées directement en base. */
describe('Catalogue public (e2e, US-10)', () => {
  let app: INestApplication;
  let db: DataSource;
  let cat: Record<string, string>;
  const http = () => request(app.getHttpServer());

  const vendeur = async (telephone: string, statut = 'ACTIF') =>
    (
      await db.query(
        `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Awa', 'Diop', $1, 'x', 'Dakar', $2) RETURNING id`,
        [telephone, statut],
      )
    )[0].id as string;

  let n = 0;
  const annonce = async (
    vendeurId: string,
    o: { statut?: string; titre?: string; categorie?: string; heuresAvant?: number; description?: string } = {},
  ) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone, statut, publiee_le)
       VALUES ($1, $2, $3, $4, $5, 'BON_ETAT', $6, 'Thiès', 'Randoulène', '771234567', $7::annonce_statut_enum,
               CASE WHEN $7::text = 'ACTIVE' THEN now() - make_interval(hours => $8) END)
       RETURNING id`,
      [
        `annonce-${n}`,
        vendeurId,
        cat[o.categorie ?? 'ordinateurs-portables'],
        o.titre ?? `Annonce ${n}`,
        o.description ?? 'Description assez longue pour une annonce de test du catalogue public SecondTech Sn.',
        1000 * n,
        o.statut ?? 'ACTIVE',
        o.heuresAvant ?? n,
      ],
    );
    await db.query(
      `INSERT INTO photos (annonce_id, url, public_id, position, principale) VALUES
         ($1, $2, $3, 0, false), ($1, $4, $5, 1, true)`,
      [
        id,
        `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/secondtech/annonces/x/${n}a`,
        `secondtech/annonces/x/${n}a`,
        `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/secondtech/annonces/x/${n}b`,
        `secondtech/annonces/x/${n}b`,
      ],
    );
    return id as string;
  };

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await db.query('TRUNCATE users, categories CASCADE');
    await seedCategories(db);
    cat = Object.fromEntries(
      (await db.query(`SELECT slug, id FROM categories`)).map((c: { slug: string; id: string }) => [c.slug, c.id]),
    );
    n = 0;
  });

  it('25 annonces dont 5 en attente → seules les 20 actives, plus récentes d’abord, sur 2 pages de 12', async () => {
    const v = await vendeur('771234567');
    for (let i = 0; i < 25; i++) await annonce(v, { statut: i % 5 === 0 ? 'EN_ATTENTE' : 'ACTIVE' });

    const p1 = await http().get('/annonces?limit=12').expect(200);
    expect(p1.body).toMatchObject({ page: 1, limit: 12, total: 20, hasMore: true });
    expect(p1.body.items).toHaveLength(12);
    const p2 = await http().get('/annonces?limit=12&page=2').expect(200);
    expect(p2.body).toMatchObject({ page: 2, total: 20, hasMore: false });
    expect(p2.body.items).toHaveLength(8);

    const all = [...p1.body.items, ...p2.body.items];
    expect(new Set(all.map((a) => a.id)).size).toBe(20);
    const dates = all.map((a) => new Date(a.publieeLe).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    expect(all[0].titre).toBe('Annonce 2'); // publiée il y a 2 h, la plus récente des actives

    const defaut = await http().get('/annonces').expect(200);
    expect(defaut.body).toMatchObject({ limit: 20, total: 20, hasMore: false });
  });

  it('carte légère : vignette 4:3 de la photo principale, jamais le téléphone ; mise en cache courte', async () => {
    const v = await vendeur('771234567');
    await annonce(v, { titre: 'HP EliteBook 840 G6' });
    const res = await http().get('/annonces').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=300');
    const [card] = res.body.items;
    expect(Object.keys(card).sort()).toEqual(['etat', 'id', 'prix', 'publieeLe', 'slug', 'thumb', 'titre', 'ville']);
    expect(card).toMatchObject({ titre: 'HP EliteBook 840 G6', prix: 1000, etat: 'BON_ETAT', ville: 'Thiès' });
    expect(card.thumb).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_fill,g_auto,ar_4:3,w_480/f_auto,q_auto/v1/secondtech/annonces/x/1b',
    );
    expect(JSON.stringify(res.body)).not.toContain('771234567');
  });

  it('un vendeur suspendu : ses annonces disparaissent du catalogue', async () => {
    const actif = await vendeur('771234567');
    const suspendu = await vendeur('781234567');
    await annonce(actif);
    await annonce(suspendu);
    await annonce(suspendu);
    expect((await http().get('/annonces').expect(200)).body.total).toBe(3);
    await db.query(`UPDATE users SET statut = 'SUSPENDU' WHERE id = $1`, [suspendu]);
    const res = await http().get('/annonces').expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items.map((a: { titre: string }) => a.titre)).toEqual(['Annonce 1']);
  });

  it('ni vendues, ni rejetées, ni archivées', async () => {
    const v = await vendeur('771234567');
    await annonce(v);
    await annonce(v, { statut: 'VENDUE' });
    await annonce(v, { statut: 'ARCHIVEE' });
    await db.query(`UPDATE annonces SET statut = 'REJETEE', motif_rejet = 'Photos floues' WHERE titre = 'Annonce 2'`);
    expect((await http().get('/annonces').expect(200)).body.total).toBe(1);
  });

  it('catégorie (ligne défilante) et mot-clé sans majuscules ni accents', async () => {
    const v = await vendeur('771234567');
    await annonce(v, { titre: 'iPhone 12 128 Go', categorie: 'telephones-et-tablettes' });
    await annonce(v, {
      titre: 'Imprimante Epson',
      categorie: 'imprimantes-et-peripheriques',
      description: 'Téléphone fourni ? Non. ' + 'x'.repeat(80),
    });
    await annonce(v, { titre: 'HP EliteBook' });
    const tel = await http().get('/annonces?categorie=telephones-et-tablettes').expect(200);
    expect(tel.body.items.map((a: { titre: string }) => a.titre)).toEqual(['iPhone 12 128 Go']);
    const q = await http()
      .get(`/annonces?q=${encodeURIComponent('TELEPHONE')}`)
      .expect(200);
    expect(q.body.items.map((a: { titre: string }) => a.titre)).toEqual(['Imprimante Epson']);
    expect((await http().get('/annonces?q=iphone').expect(200)).body.total).toBe(1);
    expect((await http().get('/annonces?q=100%25').expect(200)).body.total).toBe(0); // « % » n'est pas un joker
    expect((await http().get('/annonces?categorie=inconnue').expect(200)).body.total).toBe(0);
  });

  it('paramètres invalides → 400 en français', async () => {
    expect((await http().get('/annonces?limit=49').expect(400)).body.errors.limit).toBe('48 annonces maximum par page');
    expect((await http().get('/annonces?page=0').expect(400)).body.errors.page).toBe('Page invalide');
    expect((await http().get('/annonces?categorie=Pas%20Un%20Slug').expect(400)).body.errors.categorie).toBe(
      'Catégorie invalide',
    );
    expect((await http().get('/annonces?statut=EN_ATTENTE').expect(400)).body.errors.statut).toBe('Champ non autorisé');
  });
});

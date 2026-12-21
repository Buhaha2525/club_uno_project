import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Fiche produit publique (US-14) : GET /annonces/:id. */
describe('Fiche produit (e2e, US-14)', () => {
  let app: INestApplication;
  let db: DataSource;
  let vendeurId: string;
  let tokens: Record<'vendeur' | 'autre' | 'admin', string>;
  const http = () => request(app.getHttpServer());
  const get = (id: string, token?: string) => {
    const r = http().get(`/annonces/${id}`);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };

  const user = async (telephone: string, prenom: string, role = 'VENDEUR', creeLe = '2025-03-15') => {
    const hash = await bcrypt.hash('motdepasse', 4);
    const [{ id }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role, created_at)
       VALUES ($1, 'Diop', $2, $3, 'Thiès', 'ACTIF', $4, $5) RETURNING id`,
      [prenom, telephone, hash, role, creeLe],
    );
    const token = (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken;
    return { id: id as string, token: token as string };
  };

  let n = 0;
  const annonce = async (statut = 'ACTIVE', vendeur = vendeurId) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, negociable, ville, quartier,
                             telephone, whatsapp, marque, annee_achat, couleur, statut, publiee_le, motif_rejet)
       SELECT $1, $2, c.id, 'HP EliteBook 840 G6', 'Très bon état.' || chr(10) || 'Batterie 4 h, chargeur fourni.',
              'TRES_BON_ETAT', 185000, true, 'Dakar', 'Plateau', '771112233', '781112233', 'HP', 2022, NULL,
              $3::annonce_statut_enum, CASE WHEN $3 IN ('ACTIVE', 'VENDUE') THEN now() END,
              CASE WHEN $3 = 'REJETEE' THEN 'Photos floues' END
         FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [`hp-elitebook-840-g6-${n}`, vendeur, statut],
    );
    await db.query(
      `INSERT INTO photos (annonce_id, url, public_id, position, principale) VALUES
        ($1, 'https://res.cloudinary.com/d/image/upload/f_auto,q_auto/v1/a', 'a', 0, false),
        ($1, 'https://res.cloudinary.com/d/image/upload/f_auto,q_auto/v1/b', 'b', 1, true),
        ($1, 'http://localhost:3000/uploads/annonces/x/c.jpg', 'c', 2, false)`,
      [id],
    );
    return id as string;
  };

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    const v = await user('771112233', 'Moussa');
    vendeurId = v.id;
    tokens = {
      vendeur: v.token,
      autre: (await user('761112233', 'Fatou')).token,
      admin: (await user('701112233', 'Admin', 'ADMIN')).token,
    };
  });
  afterAll(async () => app?.close());

  it('annonce en ligne, sans compte : fiche complète, photo principale d’abord, vendeur limité, aucun numéro', async () => {
    const id = await annonce();
    await annonce(); // une 2e annonce active du même vendeur
    const res = await get(id).expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    expect(res.body).toMatchObject({
      id,
      titre: 'HP EliteBook 840 G6',
      prix: 185000,
      negociable: true,
      etat: 'TRES_BON_ETAT',
      categorie: { nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
      ville: 'Dakar',
      quartier: 'Plateau',
      description: 'Très bon état.\nBatterie 4 h, chargeur fourni.',
      marque: 'HP',
      anneeAchat: 2022,
      couleur: null,
      statut: 'ACTIVE',
      apercu: false,
      vendeur: { prenom: 'Moussa', ville: 'Thiès', annoncesActives: 2 },
    });
    expect(new Date(res.body.vendeur.membreDepuis).getUTCFullYear()).toBe(2025);
    expect(res.body.photos.map((p: { url: string; principale: boolean }) => [p.url, p.principale])).toEqual([
      ['https://res.cloudinary.com/d/image/upload/c_limit,w_1080/f_auto,q_auto/v1/b', true],
      ['https://res.cloudinary.com/d/image/upload/c_limit,w_1080/f_auto,q_auto/v1/a', false],
      ['http://localhost:3000/uploads/annonces/x/c.jpg', false],
    ]);
    const json = JSON.stringify(res.body);
    expect(json).not.toMatch(/771112233|781112233|telephone|whatsapp|Diop|motif/i);
  });

  it('annonce vendue : toujours accessible à la même adresse, statut VENDUE', async () => {
    const id = await annonce('VENDUE');
    expect((await get(id).expect(200)).body).toMatchObject({ statut: 'VENDUE', apercu: false });
  });

  it.each(['EN_ATTENTE', 'REJETEE', 'ARCHIVEE'])(
    'annonce %s : 404 sans compte ou pour un autre vendeur ; aperçu pour son vendeur et un admin',
    async (statut) => {
      const id = await annonce(statut);
      expect((await get(id).expect(404)).body).toMatchObject({
        code: 'ANNONCE_NOT_FOUND',
        message: 'Annonce introuvable.',
      });
      await get(id, tokens.autre).expect(404);
      await get(id, 'jeton-invalide').expect(404); // jeton invalide : visiteur anonyme, pas d'erreur 401
      const apercu = await get(id, tokens.vendeur).expect(200);
      expect(apercu.body).toMatchObject({ statut, apercu: true });
      expect(apercu.headers['cache-control']).toBe('private, no-store');
      expect((await get(id, tokens.admin).expect(200)).body.apercu).toBe(true);
    },
  );

  it('vendeur suspendu : ses annonces deviennent introuvables pour le public', async () => {
    const s = await user('751112233', 'Ibou');
    const id = await annonce('ACTIVE', s.id);
    await get(id).expect(200);
    await db.query(`UPDATE users SET statut = 'SUSPENDU' WHERE id = $1`, [s.id]);
    await get(id).expect(404);
    expect((await get(id, tokens.admin).expect(200)).body.apercu).toBe(true);
  });

  it('identifiant inconnu ou mal formé : 404', async () => {
    await get('00000000-0000-4000-8000-000000000000').expect(404);
    await get('hp-elitebook').expect(404);
  });
});

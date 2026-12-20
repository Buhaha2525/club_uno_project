import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedAdmin } from '../src/database/seeds/admin.seed';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { CATEGORIES_V1 } from '../src/modules/categories/categories.data';
import { createTestApp, resetSchema } from './app.factory';

describe('Catégories & seed (e2e, US-04)', () => {
  let app: INestApplication;
  let db: DataSource;

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => db.query('TRUNCATE categories, users, otp_codes CASCADE'));

  const count = async () => (await db.query('SELECT count(*)::int AS n FROM categories'))[0].n;

  describe('seed des catégories', () => {
    it('crée 9 catégories, puis toujours 9 quand on le relance', async () => {
      expect(await seedCategories(db)).toEqual({ creees: 9, misesAJour: 0 });
      expect(await count()).toBe(9);
      expect(await seedCategories(db)).toEqual({ creees: 0, misesAJour: 9 });
      expect(await count()).toBe(9);
    });

    it('remet à jour nom / icône / ordre sans réactiver une catégorie désactivée', async () => {
      await seedCategories(db);
      await db.query(`UPDATE categories SET nom = 'x', ordre = 99, actif = false WHERE slug = 'autre'`);
      await seedCategories(db);
      const [autre] = await db.query(`SELECT nom, ordre, actif FROM categories WHERE slug = 'autre'`);
      expect(autre).toEqual({ nom: 'Autre', ordre: 9, actif: false });
    });

    it('refuse un slug invalide en base (contrainte)', async () => {
      await expect(
        db.query(`INSERT INTO categories (nom, slug, icone, ordre) VALUES ('X', 'Pas Bon', 'x', 1)`),
      ).rejects.toThrow(/ck_categories_slug/);
    });
  });

  describe('GET /categories', () => {
    it('est public et renvoie les 9 catégories triées par ordre', async () => {
      await seedCategories(db);
      const res = await request(app.getHttpServer()).get('/categories').expect(200);
      expect(res.body).toHaveLength(9);
      expect(res.body.map((c: { slug: string }) => c.slug)).toEqual(CATEGORIES_V1.map((c) => c.slug));
      expect(res.body[0]).toEqual({
        id: expect.any(String),
        nom: 'Ordinateurs portables',
        slug: 'ordinateurs-portables',
        icone: 'laptop',
        ordre: 1,
      });
      expect(res.headers['cache-control']).toBe('public, max-age=300');
    });

    it('n’affiche pas les catégories désactivées', async () => {
      await seedCategories(db);
      await db.query(`UPDATE categories SET actif = false WHERE slug = 'logiciels-et-licences'`);
      const res = await request(app.getHttpServer()).get('/categories').expect(200);
      expect(res.body).toHaveLength(8);
      expect(res.body.map((c: { slug: string }) => c.slug)).not.toContain('logiciels-et-licences');
    });
  });

  describe('seed du compte admin', () => {
    const env = { ADMIN_PHONE: '77 000 00 00', ADMIN_PASSWORD: 'mot-de-passe-admin', ADMIN_PRENOM: 'Awa' };

    it('crée l’admin une seule fois, sans toucher au mot de passe ensuite', async () => {
      expect(await seedAdmin(db, env)).toEqual({ statut: 'cree', telephone: '770000000' });
      expect(await seedAdmin(db, { ...env, ADMIN_PASSWORD: 'autre-mot-de-passe' })).toEqual({
        statut: 'deja-present',
        telephone: '770000000',
      });
      const rows = await db.query(`SELECT prenom, role, statut, password_hash FROM users`);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ prenom: 'Awa', role: 'ADMIN', statut: 'ACTIF' });
      expect(await bcrypt.compare('mot-de-passe-admin', rows[0].password_hash)).toBe(true);
    });

    it('l’admin créé peut se connecter et accéder au back-office', async () => {
      await seedAdmin(db, env);
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ telephone: '770000000', password: 'mot-de-passe-admin' })
        .expect(200);
      await request(app.getHttpServer())
        .get('/admin/stats')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);
    });

    it('reset: true (seed:admin) remplace le mot de passe et promeut un vendeur', async () => {
      await db.query(
        `INSERT INTO users (prenom, nom, telephone, password_hash, ville) VALUES ('Moussa', 'Diop', '770000000', 'x', 'Thiès')`,
      );
      await expect(seedAdmin(db, env)).rejects.toThrow(/appartient déjà à un vendeur/);
      expect(await seedAdmin(db, env, { reset: true })).toEqual({ statut: 'mis-a-jour', telephone: '770000000' });
      const [row] = await db.query(`SELECT prenom, role, statut, ville FROM users`);
      expect(row).toEqual({ prenom: 'Awa', role: 'ADMIN', statut: 'ACTIF', ville: 'Thiès' });
    });

    it('est ignoré sans variables, refuse une configuration invalide', async () => {
      expect((await seedAdmin(db, {})).statut).toBe('ignore');
      await expect(seedAdmin(db, { ...env, ADMIN_PHONE: '12' })).rejects.toThrow(/ADMIN_PHONE/);
      await expect(seedAdmin(db, { ...env, ADMIN_PASSWORD: 'court' })).rejects.toThrow(/12 caractères/);
      expect(await db.query(`SELECT * FROM users`)).toHaveLength(0);
    });
  });
});

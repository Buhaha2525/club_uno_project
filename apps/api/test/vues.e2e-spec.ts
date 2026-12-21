import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

const V1 = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';
const V2 = '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b';

/** Compteur de vues (US-19) : une vue par visiteur et par annonce sur 24 h, hors vendeur et admin. */
describe('Compteur de vues (e2e, US-19)', () => {
  let app: INestApplication;
  let db: DataSource;
  let vendeurId: string;
  const tokens: Record<'vendeur' | 'autre' | 'admin', string> = { vendeur: '', autre: '', admin: '' };
  const http = () => request(app.getHttpServer());

  const user = async (telephone: string, role = 'VENDEUR') => {
    const hash = await bcrypt.hash('motdepasse', 4);
    const [{ id }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role)
       VALUES ('Moussa', 'Diop', $1, $2, 'Dakar', 'ACTIF', $3) RETURNING id`,
      [telephone, hash, role],
    );
    const token = (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken;
    return { id: id as string, token: token as string };
  };
  let n = 0;
  const annonce = async (statut = 'ACTIVE') => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone,
                             statut, motif_rejet)
       SELECT $1, $2, c.id, 'HP EliteBook', 'Description.', 'BON_ETAT', 1000, 'Dakar', 'Plateau', '771112233',
              $3::annonce_statut_enum, CASE WHEN $3 = 'REJETEE' THEN 'Photos floues' END FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [`hp-${n}`, vendeurId, statut],
    );
    return id as string;
  };
  const vue = (id: string, visiteur?: string, token?: string, ua = 'Mozilla/5.0 (Linux; Android 13)') => {
    const r = http().post(`/annonces/${id}/vue`).set('User-Agent', ua);
    if (token) r.set('Authorization', `Bearer ${token}`);
    return r.send(visiteur ? { visiteur } : {});
  };
  const vues = async (id: string) => (await db.query('SELECT vues FROM annonces WHERE id = $1', [id]))[0].vues;

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    const v = await user('771112233');
    vendeurId = v.id;
    tokens.vendeur = v.token;
    tokens.autre = (await user('761112233')).token;
    tokens.admin = (await user('701112233', 'ADMIN')).token;
  });
  afterAll(async () => app?.close());

  it('même navigateur 5 fois → +1 ; autre téléphone → +1 ; visiteur connecté (autre vendeur) compte', async () => {
    const id = await annonce();
    for (let i = 0; i < 5; i++) await vue(id, V1).expect(204);
    expect(await vues(id)).toBe(1);
    await vue(id, V2).expect(204);
    expect(await vues(id)).toBe(2);
    await vue(id, undefined, tokens.autre).expect(204);
    expect(await vues(id)).toBe(3);
  });

  it('le vendeur et l’admin qui ouvrent la fiche → +0', async () => {
    const id = await annonce();
    await vue(id, V1, tokens.vendeur).expect(204);
    await vue(id, V2, tokens.admin).expect(204);
    expect(await vues(id)).toBe(0);
  });

  it('une nouvelle vue compte 24 h après ; l’empreinte gardée n’est pas l’identifiant', async () => {
    const id = await annonce();
    await vue(id, V1).expect(204);
    const [trace] = await db.query('SELECT visiteur FROM annonce_vues WHERE annonce_id = $1', [id]);
    expect(trace.visiteur).toMatch(/^[0-9a-f]{64}$/);
    expect(trace.visiteur).not.toContain(V1.slice(0, 8));
    await db.query(`UPDATE annonce_vues SET vu_le = now() - interval '25 hours' WHERE annonce_id = $1`, [id]);
    await vue(id, V1).expect(204);
    expect(await vues(id)).toBe(2);
  });

  it('sans identifiant : IP + navigateur (deux navigateurs sur le même Wi-Fi comptent chacun)', async () => {
    const id = await annonce();
    await vue(id).expect(204);
    await vue(id).expect(204);
    expect(await vues(id)).toBe(1);
    await vue(id, undefined, undefined, 'Mozilla/5.0 (iPhone)').expect(204);
    expect(await vues(id)).toBe(2);
  });

  it('annonce non en ligne → jamais comptée ; réponse identique (204) ; identifiants invalides', async () => {
    for (const statut of ['EN_ATTENTE', 'VENDUE', 'ARCHIVEE', 'REJETEE']) {
      const id = await annonce(statut);
      await vue(id, V1).expect(204);
      expect(await vues(id)).toBe(0);
    }
    await vue('00000000-0000-4000-8000-000000000000', V1).expect(204);
    await vue('pas-un-id', V1).expect(404);
    await http()
      .post(`/annonces/${await annonce()}/vue`)
      .send({ visiteur: 'pas-un-uuid' })
      .expect(400);
  });

  it('vues dans l’espace vendeur et total dans les statistiques admin', async () => {
    const id = await annonce();
    await vue(id, V1).expect(204);
    const mes = (await http().get('/vendeur/annonces').set('Authorization', `Bearer ${tokens.vendeur}`).expect(200))
      .body;
    expect(mes.find((a: { id: string }) => a.id === id).vues).toBe(1);
    const [{ total }] = await db.query('SELECT sum(vues)::int AS total FROM annonces');
    const stats = (await http().get('/admin/stats').set('Authorization', `Bearer ${tokens.admin}`).expect(200)).body;
    expect(stats.annonces).toEqual({ vuesTotal: total });
  });

  it('supprimer l’annonce efface ses traces de vues', async () => {
    const id = await annonce();
    await vue(id, V1).expect(204);
    await http().delete(`/annonces/${id}`).set('Authorization', `Bearer ${tokens.vendeur}`).expect(204);
    expect(await db.query('SELECT 1 FROM annonce_vues WHERE annonce_id = $1', [id])).toHaveLength(0);
  });
});

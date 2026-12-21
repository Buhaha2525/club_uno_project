import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Espace vendeur (US-17) : GET /vendeur/annonces, une annonce par statut, aperçu de la fiche. */
describe('Mes annonces (e2e, US-17)', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());

  const user = async (telephone: string, prenom: string) => {
    const hash = await bcrypt.hash('motdepasse', 4);
    const [{ id }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role)
       VALUES ($1, 'Diop', $2, $3, 'Dakar', 'ACTIF', 'VENDEUR') RETURNING id`,
      [prenom, telephone, hash],
    );
    const token = (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken;
    return { id: id as string, token: token as string };
  };

  let n = 0;
  const annonce = async (vendeur: string, statut: string, vues = 0) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone,
                             statut, vues, motif_rejet, created_at)
       SELECT $1, $2, c.id, $3, 'Description de test.', 'BON_ETAT', 50000, 'Dakar', 'Médina', '771112233',
              $4::annonce_statut_enum, $5, CASE WHEN $4 = 'REJETEE' THEN 'Photos floues' END,
              now() - make_interval(mins => 100 - $6::int)
         FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [`annonce-${n}`, vendeur, `Annonce ${statut}`, statut, vues, n],
    );
    return id as string;
  };

  let moussa: { id: string; token: string };
  let fatou: { id: string; token: string };
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    moussa = await user('771112233', 'Moussa');
    fatou = await user('761112233', 'Fatou');
    for (const s of ['EN_ATTENTE', 'ACTIVE', 'VENDUE', 'ARCHIVEE', 'REJETEE']) ids[s] = await annonce(moussa.id, s, 7);
    await annonce(fatou.id, 'ACTIVE');
  });
  afterAll(async () => app?.close());

  it('toutes mes annonces, une par statut, les plus récentes d’abord, avec vues et motif de rejet', async () => {
    const res = await http().get('/vendeur/annonces').set('Authorization', `Bearer ${moussa.token}`).expect(200);
    expect(res.body.map((a: { statut: string }) => a.statut)).toEqual([
      'REJETEE',
      'ARCHIVEE',
      'VENDUE',
      'ACTIVE',
      'EN_ATTENTE',
    ]);
    expect(res.body[0]).toMatchObject({ id: ids.REJETEE, motifRejet: 'Photos floues', vues: 7, prix: 50000 });
    expect(res.body[1].motifRejet).toBeNull();
    for (const a of res.body) expect(a).not.toHaveProperty('telephone');
  });

  it('jamais les annonces d’un autre vendeur ; connexion obligatoire', async () => {
    const res = await http().get('/vendeur/annonces').set('Authorization', `Bearer ${fatou.token}`).expect(200);
    expect(res.body).toHaveLength(1);
    await http().get('/vendeur/annonces').expect(401);
  });

  it('« Voir la fiche » : le vendeur voit son annonce non publiée en aperçu, pas les autres', async () => {
    for (const s of ['EN_ATTENTE', 'ARCHIVEE', 'REJETEE']) {
      const r = await http().get(`/annonces/${ids[s]}`).set('Authorization', `Bearer ${moussa.token}`).expect(200);
      expect(r.body).toMatchObject({ statut: s, apercu: true });
      await http().get(`/annonces/${ids[s]}`).set('Authorization', `Bearer ${fatou.token}`).expect(404);
      await http().get(`/annonces/${ids[s]}`).expect(404);
    }
  });

  it('« Modifier » : une annonce rejetée corrigée repasse en attente, motif effacé', async () => {
    const auth = { Authorization: `Bearer ${moussa.token}` };
    await http().patch(`/annonces/${ids.REJETEE}`).set(auth).send({ titre: 'Annonce corrigée' }).expect(200);
    const res = await http().get('/vendeur/annonces').set(auth).expect(200);
    expect(res.body.find((a: { id: string }) => a.id === ids.REJETEE)).toMatchObject({
      titre: 'Annonce corrigée',
      statut: 'EN_ATTENTE',
      motifRejet: null,
    });
    await http().patch(`/annonces/${ids.VENDUE}`).set(auth).send({ titre: 'Annonce vendue' }).expect(409);
  });
});

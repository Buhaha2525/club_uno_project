import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

/** Cycle de vie d'une annonce côté vendeur (US-18) : vendue, archiver, réactiver, supprimer. */
describe('Statuts et suppression (e2e, US-18)', () => {
  let app: INestApplication;
  let db: DataSource;
  let categorieId: string;
  const tokens: Record<'moussa' | 'fatou' | 'admin', string> = { moussa: '', fatou: '', admin: '' };
  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  const user = async (telephone: string, prenom: string, role = 'VENDEUR') => {
    const hash = await bcrypt.hash('motdepasse', 4);
    await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role)
       VALUES ($1, 'Fall', $2, $3, 'Dakar', 'ACTIF', $4)`,
      [prenom, telephone, hash, role],
    );
    return (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken as string;
  };

  /** Annonce créée par l'API avec une vraie photo, puis passée au statut voulu (la modération est l'US-20). */
  const annonce = async (statut = 'ACTIVE', t = tokens.moussa) => {
    const photo = (await http().post('/uploads/photos').set(as(t)).attach('photo', JPEG, 'p.jpg').expect(201)).body;
    const { id } = (
      await http()
        .post('/annonces')
        .set(as(t))
        .send({
          titre: 'HP EliteBook 840 G6',
          categorieId,
          etat: 'BON_ETAT',
          description:
            'PC portable en bon état, batterie correcte, chargeur d’origine fourni, aucune rayure sur l’écran.',
          prix: 185000,
          ville: 'Dakar',
          quartier: 'Plateau',
          telephone: '771234567',
          photos: [{ publicId: photo.publicId }],
        })
        .expect(201)
    ).body;
    await db.query(
      `UPDATE annonces SET statut = $2::annonce_statut_enum,
              publiee_le = CASE WHEN $2 = 'ACTIVE' THEN now() END WHERE id = $1`,
      [id, statut],
    );
    return { id: id as string, publicId: photo.publicId as string };
  };
  const statut = (id: string, action: string, t = tokens.moussa) =>
    http().post(`/annonces/${id}/statut`).set(as(t)).send({ action });
  const auCatalogue = async (id: string) =>
    (await http().get('/annonces').expect(200)).body.items.some((a: { id: string }) => a.id === id);

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    categorieId = (await db.query(`SELECT id FROM categories WHERE slug = 'ordinateurs-portables'`))[0].id;
    tokens.moussa = await user('771234567', 'Moussa');
    tokens.fatou = await user('761234567', 'Fatou');
    tokens.admin = await user('701234567', 'Awa', 'ADMIN');
  });
  afterAll(async () => app?.close());

  it('marquer vendu : retirée du catalogue, la fiche reste à la même adresse avec le statut Vendue', async () => {
    const { id } = await annonce();
    expect(await auCatalogue(id)).toBe(true);
    const res = await statut(id, 'vendue').expect(200);
    expect(res.body).toEqual({ id, statut: 'VENDUE', message: 'Annonce marquée comme vendue.' });
    expect(await auCatalogue(id)).toBe(false);
    expect((await http().get(`/annonces/${id}`).expect(200)).body).toMatchObject({ statut: 'VENDUE', apercu: false });
    const [{ vendue_le }] = await db.query('SELECT vendue_le FROM annonces WHERE id = $1', [id]);
    expect(vendue_le).not.toBeNull();
  });

  it('archiver puis réactiver : invisible, puis En attente (file de modération)', async () => {
    const { id } = await annonce();
    await statut(id, 'archiver').expect(200);
    expect(await auCatalogue(id)).toBe(false);
    await http().get(`/annonces/${id}`).expect(404); // visible seulement par son vendeur
    const res = await statut(id, 'reactiver').expect(200);
    expect(res.body.statut).toBe('EN_ATTENTE');
    const mes = (await http().get('/vendeur/annonces').set(as(tokens.moussa)).expect(200)).body;
    expect(mes.find((a: { id: string }) => a.id === id).statut).toBe('EN_ATTENTE');
  });

  it('transitions interdites → 400 avec message clair ; action inconnue → 400', async () => {
    const { id } = await annonce('EN_ATTENTE');
    const res = await statut(id, 'vendue').expect(400);
    expect(res.body).toMatchObject({
      code: 'ANNONCE_TRANSITION_INVALIDE',
      message: 'Seule une annonce en ligne peut être marquée comme vendue.',
    });
    await statut(id, 'reactiver').expect(400);
    await statut(id, 'archiver').expect(400);
    await statut(id, 'publier').expect(400);
  });

  it('seul le propriétaire change le statut ; connexion obligatoire ; id inconnu → 404', async () => {
    const { id } = await annonce();
    await statut(id, 'vendue', tokens.fatou).expect(403);
    await statut(id, 'vendue', tokens.admin).expect(403);
    await http().post(`/annonces/${id}/statut`).send({ action: 'vendue' }).expect(401);
    await statut('00000000-0000-4000-8000-000000000000', 'vendue').expect(404);
    await statut('pas-un-id', 'vendue').expect(404);
  });

  it('supprimer : annonce, photos en base et fichier effacés ; plus rien ensuite', async () => {
    const { id, publicId } = await annonce('VENDUE');
    const fichier = join(process.env.UPLOAD_DIR!, publicId);
    expect(existsSync(fichier)).toBe(true);
    await http().delete(`/annonces/${id}`).set(as(tokens.fatou)).expect(403);
    await http().delete(`/annonces/${id}`).set(as(tokens.moussa)).expect(204);
    expect(existsSync(fichier)).toBe(false);
    expect(await db.query('SELECT 1 FROM photos WHERE annonce_id = $1', [id])).toHaveLength(0);
    await http().get(`/annonces/${id}`).set(as(tokens.moussa)).expect(404);
    await http().delete(`/annonces/${id}`).set(as(tokens.moussa)).expect(404);
  });

  it('un admin peut supprimer n’importe quelle annonce : action journalisée', async () => {
    const { id } = await annonce('ACTIVE', tokens.fatou);
    await http().delete(`/annonces/${id}`).set(as(tokens.admin)).expect(204);
    const [log] = await db.query(`SELECT admin_nom, action, entite, details FROM admin_logs WHERE entite_id = $1`, [
      id,
    ]);
    expect(log).toMatchObject({
      admin_nom: 'Awa Fall',
      action: 'ANNONCE_SUPPRIMEE',
      entite: 'ANNONCE',
      details: { titre: 'HP EliteBook 840 G6', statut: 'ACTIVE' },
    });
  });
});

import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { cloudinarySign } from '../src/modules/uploads/photo-storage';
import { createTestApp, resetSchema } from './app.factory';

/**
 * US-07 avec PHOTO_STORAGE=cloudinary : le navigateur envoie les photos à Cloudinary (non appelé ici),
 * l'API signe l'envoi puis vérifie la réponse de Cloudinary à la création de l'annonce.
 */
const CLOUD = {
  PHOTO_STORAGE: 'cloudinary',
  CLOUDINARY_CLOUD_NAME: 'secondtech-test',
  CLOUDINARY_API_KEY: '987654321',
  CLOUDINARY_API_SECRET: 'secret-e2e-uniquement',
  CLOUDINARY_FOLDER: 'secondtech/annonces',
};

describe('Photos Cloudinary (e2e, US-07)', () => {
  let app: INestApplication;
  let db: DataSource;
  let token: string;
  let userId: string;
  let categorieId: string;
  const saved: Record<string, string | undefined> = {};
  const http = () => request(app.getHttpServer());

  /** Ce que Cloudinary renverrait au navigateur après l'envoi. */
  const recue = (publicId: string, version = 1766000123) => ({
    publicId,
    version,
    signature: cloudinarySign({ public_id: publicId, version }, CLOUD.CLOUDINARY_API_SECRET),
  });
  const annonce = (photos: object[]) => ({
    titre: 'Dell Latitude 7490 – i7, 16 Go',
    categorieId,
    etat: 'BON_ETAT',
    description: 'Portable professionnel en bon état, batterie correcte, écran sans rayure, chargeur fourni avec.',
    prix: 150000,
    ville: 'Dakar',
    quartier: 'Mermoz',
    telephone: '771234567',
    photos,
  });

  beforeAll(async () => {
    for (const [k, v] of Object.entries(CLOUD)) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    categorieId = (await db.query(`SELECT id FROM categories WHERE slug = 'ordinateurs-portables'`))[0].id;
    const hash = await bcrypt.hash('motdepasse', 4);
    userId = (
      await db.query(
        `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Awa', 'Diop', '771234567', $1, 'Dakar', 'ACTIF') RETURNING id`,
        [hash],
      )
    )[0].id;
    token = (await http().post('/auth/login').send({ telephone: '771234567', password: 'motdepasse' }).expect(200)).body
      .accessToken;
  });
  afterAll(async () => {
    await app?.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('POST /uploads/signature : envoi direct signé, dans le dossier du vendeur, sans le secret', async () => {
    await http().post('/uploads/signature').expect(401);
    const res = await http().post('/uploads/signature').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body).toMatchObject({
      provider: 'cloudinary',
      uploadUrl: 'https://api.cloudinary.com/v1_1/secondtech-test/image/upload',
      fileField: 'file',
      fields: {
        api_key: '987654321',
        folder: `secondtech/annonces/${userId}`,
        allowed_formats: 'jpg,png,webp',
        transformation: 'c_limit,w_1600,h_1600',
      },
    });
    const { signature, api_key: _k, ...signed } = res.body.fields;
    expect(signature).toBe(cloudinarySign(signed, CLOUD.CLOUDINARY_API_SECRET));
    expect(JSON.stringify(res.body)).not.toContain(CLOUD.CLOUDINARY_API_SECRET);
  });

  it('POST /uploads/photos est fermé : les photos ne passent pas par le serveur', async () => {
    const res = await http()
      .post('/uploads/photos')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', Buffer.from('ffd8ffe0', 'hex'), 'a.jpg')
      .expect(400);
    expect(res.body.code).toBe('PHOTO_STORAGE_EXTERNAL');
  });

  it('POST /annonces accepte les photos reçues par Cloudinary et enregistre leur URL', async () => {
    const dossier = `secondtech/annonces/${userId}`;
    const photos = [recue(`${dossier}/aaa111`), { ...recue(`${dossier}/bbb222`, 1766000200), principale: true }];
    const res = await http()
      .post('/annonces')
      .set('Authorization', `Bearer ${token}`)
      .send(annonce(photos))
      .expect(201);
    const rows = await db.query(
      `SELECT public_id, url, principale FROM photos WHERE annonce_id = $1 ORDER BY position`,
      [res.body.id],
    );
    expect(rows).toEqual([
      {
        public_id: `${dossier}/aaa111`,
        url: `https://res.cloudinary.com/secondtech-test/image/upload/f_auto,q_auto/v1766000123/${dossier}/aaa111`,
        principale: false,
      },
      {
        public_id: `${dossier}/bbb222`,
        url: `https://res.cloudinary.com/secondtech-test/image/upload/f_auto,q_auto/v1766000200/${dossier}/bbb222`,
        principale: true,
      },
    ]);
  });

  it('GET /vendeur/annonces : vignette 4:3 recadrée par Cloudinary sur la photo principale', async () => {
    const res = await http().get('/vendeur/annonces').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body[0].thumb).toBe(
      `https://res.cloudinary.com/secondtech-test/image/upload/c_fill,g_auto,ar_4:3,w_480/f_auto,q_auto/v1766000200/secondtech/annonces/${userId}/bbb222`,
    );
  });

  it('POST /annonces refuse une photo non signée, falsifiée ou d’un autre vendeur', async () => {
    const send = (photos: object[]) =>
      http().post('/annonces').set('Authorization', `Bearer ${token}`).send(annonce(photos)).expect(400);
    const p = `secondtech/annonces/${userId}/ccc333`;
    await send([{ publicId: p }]);
    await send([{ ...recue(p), signature: '0'.repeat(40) }]);
    await send([recue('secondtech/annonces/22222222-2222-4222-8222-222222222222/ddd444')]);
    const res = await send([{ ...recue(p), signature: 'pas-hex' }]);
    expect(res.body.errors.photos).toBe('Photo invalide');
  });
});

import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Contact du vendeur (US-15) : POST /annonces/:id/contact. Application dédiée : compteur de limite propre. */
describe('Contact du vendeur (e2e, US-15)', () => {
  let app: INestApplication;
  let db: DataSource;
  let vendeurId: string;
  const saved = { web: process.env.WEB_PUBLIC_URL };
  const http = () => request(app.getHttpServer());
  const contact = (id: string, canal: unknown) => http().post(`/annonces/${id}/contact`).send({ canal });

  let n = 0;
  const annonce = async (o: { statut?: string; whatsapp?: string | null; titre?: string } = {}) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone, whatsapp, statut, publiee_le, motif_rejet)
       SELECT $1, $2, c.id, $3, 'Description de test suffisamment longue pour une annonce.', 'BON_ETAT', 185000, 'Dakar', 'Plateau',
              '771112233', $4, $5::annonce_statut_enum, now(), CASE WHEN $5 = 'REJETEE' THEN 'Photos floues' END
         FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [
        `hp-elitebook-840-g6-${n}`,
        vendeurId,
        o.titre ?? 'HP EliteBook 840 G6',
        o.whatsapp ?? null,
        o.statut ?? 'ACTIVE',
      ],
    );
    return id as string;
  };

  beforeAll(async () => {
    process.env.WEB_PUBLIC_URL = 'https://secondtech.sn/';
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    [{ id: vendeurId }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Moussa', 'Diop', '771112233', $1, 'Dakar', 'ACTIF') RETURNING id`,
      [await bcrypt.hash('motdepasse', 4)],
    );
  });
  afterAll(async () => {
    await app?.close();
    if (saved.web === undefined) delete process.env.WEB_PUBLIC_URL;
    else process.env.WEB_PUBLIC_URL = saved.web;
  });

  it('WhatsApp : conversation avec le vendeur et message pré-rempli (titre + lien de l’annonce), sans compte', async () => {
    const id = await annonce({ titre: 'HP EliteBook 840 G6 – i5, 16 Go' });
    const res = await contact(id, 'whatsapp').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const url = new URL(res.body.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/221771112233');
    expect(url.searchParams.get('text')).toBe(
      `Bonjour, je suis intéressé(e) par votre annonce « HP EliteBook 840 G6 – i5, 16 Go » vue sur SecondTech Sn : https://secondtech.sn/annonce/hp-elitebook-840-g6-1-${id}`,
    );
  });

  it('numéro WhatsApp différent : utilisé pour WhatsApp ; l’appel garde le téléphone', async () => {
    const id = await annonce({ whatsapp: '781234567' });
    expect((await contact(id, 'whatsapp').expect(200)).body.url).toMatch(/^https:\/\/wa\.me\/221781234567\?text=/);
    expect((await contact(id, 'appel').expect(200)).body).toEqual({ url: 'tel:+221771112233' });
  });

  it('annonce vendue → 409 ; en attente, rejetée, archivée ou inconnue → 404 ; canal invalide → 400', async () => {
    expect((await contact(await annonce({ statut: 'VENDUE' }), 'appel').expect(409)).body).toMatchObject({
      code: 'ANNONCE_INDISPONIBLE',
      message: 'Ce produit n’est plus disponible.',
    });
    for (const statut of ['EN_ATTENTE', 'REJETEE', 'ARCHIVEE'])
      await contact(await annonce({ statut }), 'appel').expect(404);
    await contact('00000000-0000-4000-8000-000000000000', 'appel').expect(404);
    expect((await contact(await annonce(), 'sms').expect(400)).body.errors).toEqual({
      canal: 'Canal : whatsapp ou appel',
    });
  });

  it('20 demandes par minute et par IP : au-delà, 429 en français', async () => {
    const id = await annonce();
    const statuts: number[] = [];
    let dernier: request.Response | undefined;
    for (let i = 0; i < 25; i++) {
      dernier = await contact(id, i % 2 ? 'whatsapp' : 'appel');
      statuts.push(dernier.status);
    }
    expect(statuts.slice(-5)).toEqual([429, 429, 429, 429, 429]);
    expect(statuts.filter((s) => s === 200).length).toBeGreaterThan(0);
    expect(dernier!.body).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Trop de demandes. Réessayez dans une minute.',
    });
  });

  it('la limite des envois de photos (US-06) s’applique bien désormais', async () => {
    const before = process.env.UPLOAD_RATE_LIMIT_PER_MINUTE;
    process.env.UPLOAD_RATE_LIMIT_PER_MINUTE = '3';
    try {
      const token = (
        await http().post('/auth/login').send({ telephone: '771112233', password: 'motdepasse' }).expect(200)
      ).body.accessToken;
      const statuts: number[] = [];
      for (let i = 0; i < 4; i++)
        statuts.push((await http().post('/uploads/photos').set('Authorization', `Bearer ${token}`)).status);
      expect(statuts).toEqual([400, 400, 400, 429]);
    } finally {
      if (before === undefined) delete process.env.UPLOAD_RATE_LIMIT_PER_MINUTE;
      else process.env.UPLOAD_RATE_LIMIT_PER_MINUTE = before;
    }
  });
});

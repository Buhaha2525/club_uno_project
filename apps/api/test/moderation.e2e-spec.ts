import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

/** Modération des annonces par l'admin (US-20). */
describe('Modération (e2e, US-20)', () => {
  let app: INestApplication;
  let db: DataSource;
  let categorieId: string;
  const t: Record<'vendeur' | 'admin' | 'admin2', string> = { vendeur: '', admin: '', admin2: '' };
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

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
  /** Annonce déposée par le vendeur, comme sur le site : elle arrive « En attente ». */
  const deposer = async (titre: string) => {
    const photo = (await http().post('/uploads/photos').set(as(t.vendeur)).attach('photo', JPEG, 'p.jpg').expect(201))
      .body;
    return (
      await http()
        .post('/annonces')
        .set(as(t.vendeur))
        .send({
          titre,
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
    ).body.id as string;
  };
  const file = async (token = t.admin) => (await http().get('/admin/annonces').set(as(token)).expect(200)).body;
  const auCatalogue = async (id: string) =>
    (await http().get('/annonces').expect(200)).body.items.some((a: { id: string }) => a.id === id);

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    categorieId = (await db.query(`SELECT id FROM categories WHERE slug = 'ordinateurs-portables'`))[0].id;
    t.vendeur = await user('771234567', 'Moussa');
    t.admin = await user('701234567', 'Awa', 'ADMIN');
    t.admin2 = await user('702234567', 'Ibou', 'ADMIN');
  });
  afterAll(async () => app?.close());

  it('3 annonces déposées → file de la plus ancienne à la plus récente, avec photos, description et vendeur', async () => {
    const ids = [await deposer('Annonce 1'), await deposer('Annonce 2'), await deposer('Annonce 3')];
    const res = await file();
    expect(res.total).toBe(3);
    expect(res.items.map((a: { id: string }) => a.id)).toEqual(ids);
    expect(res.items[0]).toMatchObject({
      titre: 'Annonce 1',
      statut: 'EN_ATTENTE',
      description: expect.stringContaining('PC portable'),
      categorie: { nom: 'Ordinateurs portables' },
      vendeur: { prenom: 'Moussa', nom: 'Fall', ville: 'Dakar' },
    });
    expect(res.items[0].photos).toHaveLength(1);
    expect(JSON.stringify(res)).not.toContain('771234567'); // jamais le numéro du vendeur
  });

  it('valider en un clic → en ligne au catalogue, date de publication, journal', async () => {
    const id = await deposer('À valider');
    expect(await auCatalogue(id)).toBe(false);
    const res = await http().post(`/admin/annonces/${id}/valider`).set(as(t.admin)).expect(200);
    expect(res.body).toEqual({ id, statut: 'ACTIVE', message: 'Annonce validée : elle est en ligne.' });
    expect(await auCatalogue(id)).toBe(true);
    const [a] = await db.query('SELECT publiee_le FROM annonces WHERE id = $1', [id]);
    expect(a.publiee_le).not.toBeNull();
    const [log] = await db.query('SELECT admin_nom, action FROM admin_logs WHERE entite_id = $1', [id]);
    expect(log).toEqual({ admin_nom: 'Awa Fall', action: 'ANNONCE_VALIDEE' });
    expect((await file()).items.some((x: { id: string }) => x.id === id)).toBe(false);
  });

  it('rejeter sans motif → refusé ; avec motif → le vendeur le voit ; corrigée, elle revient en fin de file', async () => {
    const id = await deposer('À rejeter');
    for (const body of [{}, { motif: '' }, { motif: '  ' }, { motif: 'x'.repeat(501) }])
      await http().post(`/admin/annonces/${id}/rejeter`).set(as(t.admin)).send(body).expect(400);
    await http()
      .post(`/admin/annonces/${id}/rejeter`)
      .set(as(t.admin))
      .send({ motif: '  Photos floues ou absentes  ' })
      .expect(200);
    const mes = (await http().get('/vendeur/annonces').set(as(t.vendeur)).expect(200)).body;
    expect(mes.find((a: { id: string }) => a.id === id)).toMatchObject({
      statut: 'REJETEE',
      motifRejet: 'Photos floues ou absentes',
    });
    const [log] = await db.query('SELECT action, details FROM admin_logs WHERE entite_id = $1', [id]);
    expect(log).toMatchObject({ action: 'ANNONCE_REJETEE', details: { motif: 'Photos floues ou absentes' } });

    await http().patch(`/annonces/${id}`).set(as(t.vendeur)).send({ titre: 'À rejeter, photos refaites' }).expect(200);
    const items = (await file()).items;
    expect(items.at(-1)).toMatchObject({ id, statut: 'EN_ATTENTE', motifRejet: null });
  });

  it('deux admins en même temps : un seul gagne, l’autre reçoit 409 avec le statut', async () => {
    const id = await deposer('Concurrence');
    const [a, b] = await Promise.all([
      http().post(`/admin/annonces/${id}/valider`).set(as(t.admin)),
      http().post(`/admin/annonces/${id}/rejeter`).set(as(t.admin2)).send({ motif: 'Doublon' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const perdant = a.status === 409 ? a : b;
    expect(perdant.body).toMatchObject({
      code: 'ANNONCE_DEJA_MODEREE',
      message: expect.stringContaining('déjà été traitée'),
    });
    expect(await db.query('SELECT 1 FROM admin_logs WHERE entite_id = $1', [id])).toHaveLength(1);
  });

  it('réservé aux admins : vendeur → 403, sans compte → 401 ; id inconnu → 404', async () => {
    const id = await deposer('Protégée');
    await http().get('/admin/annonces').set(as(t.vendeur)).expect(403);
    await http().post(`/admin/annonces/${id}/valider`).set(as(t.vendeur)).expect(403);
    await http().get('/admin/annonces').expect(401);
    await http().post('/admin/annonces/00000000-0000-4000-8000-000000000000/valider').set(as(t.admin)).expect(404);
    await http().post('/admin/annonces/pas-un-id/valider').set(as(t.admin)).expect(404);
    await http().get('/admin/annonces?statut=INCONNU').set(as(t.admin)).expect(400);
  });

  it('autres statuts consultables ; compteurs de l’écran de modération', async () => {
    const rejetees = (await http().get('/admin/annonces?statut=REJETEE').set(as(t.admin)).expect(200)).body;
    expect(rejetees.items.every((a: { statut: string }) => a.statut === 'REJETEE')).toBe(true);
    const stats = (await http().get('/admin/stats').set(as(t.admin)).expect(200)).body;
    const parStatut: Array<{ statut: string; n: number }> = await db.query(
      'SELECT statut, count(*)::int AS n FROM annonces GROUP BY statut',
    );
    const n = (s: string) => parStatut.find((r) => r.statut === s)?.n ?? 0;
    expect(stats.annonces).toMatchObject({ enAttente: n('EN_ATTENTE'), actives: n('ACTIVE'), vuesTotal: 0 });
    expect(stats.vendeurs.total).toBe(1);
  });
});

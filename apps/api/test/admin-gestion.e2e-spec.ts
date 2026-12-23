import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

/** Gestion des catégories et des comptes vendeurs par l'admin (US-22). */
describe('Admin : catégories et vendeurs (e2e, US-22)', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  let admin: string;
  let admin2Id: string;

  const user = async (telephone: string, prenom: string, role = 'VENDEUR', statut = 'ACTIF') => {
    const hash = await bcrypt.hash('motdepasse', 4);
    const [{ id }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role)
       VALUES ($1, 'Diop', $2, $3, 'Thiès', $4, $5) RETURNING id`,
      [prenom, telephone, hash, statut, role],
    );
    return id as string;
  };
  const login = (telephone: string) => http().post('/auth/login').send({ telephone, password: 'motdepasse' });
  const token = async (telephone: string) => (await login(telephone).expect(200)).body.accessToken as string;
  /** Annonce en ligne avec une vraie photo, déposée par l'API puis validée par l'admin. */
  const annonceEnLigne = async (t: string) => {
    const photo = (await http().post('/uploads/photos').set(as(t)).attach('photo', JPEG, 'p.jpg').expect(201)).body;
    const categorieId = (await db.query(`SELECT id FROM categories WHERE slug = 'ordinateurs-portables'`))[0].id;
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
    await http().post(`/admin/annonces/${id}/valider`).set(as(admin)).expect(200);
    return { id: id as string, publicId: photo.publicId as string };
  };
  const auCatalogue = async (id: string) =>
    (await http().get('/annonces').expect(200)).body.items.some((a: { id: string }) => a.id === id);

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    await user('701234567', 'Awa', 'ADMIN');
    admin2Id = await user('702234567', 'Ibou', 'ADMIN');
    admin = await token('701234567');
  });
  afterAll(async () => app?.close());

  describe('catégories', () => {
    it('liste toutes les catégories avec leur nombre d’annonces ; vendeur → 403', async () => {
      const res = await http().get('/admin/categories').set(as(admin)).expect(200);
      expect(res.body).toHaveLength(9);
      expect(res.body[0]).toMatchObject({ nom: 'Ordinateurs portables', ordre: 1, actif: true, annonces: 0 });
      await user('771111111', 'Vendeur');
      await http()
        .get('/admin/categories')
        .set(as(await token('771111111')))
        .expect(403);
    });

    it('« Consoles de jeux » : slug généré, en dernier, et aussitôt dans le formulaire de dépôt', async () => {
      const res = await http()
        .post('/admin/categories')
        .set(as(admin))
        .send({ nom: '  Consoles   de jeux ' })
        .expect(201);
      expect(res.body).toMatchObject({
        nom: 'Consoles de jeux',
        slug: 'consoles-de-jeux',
        ordre: 10,
        actif: true,
        annonces: 0,
      });
      const publiques = (await http().get('/categories').expect(200)).body;
      expect(publiques.at(-1)).toMatchObject({ nom: 'Consoles de jeux', slug: 'consoles-de-jeux' });
      const [log] = await db.query(`SELECT action, details FROM admin_logs WHERE entite_id = $1`, [res.body.id]);
      expect(log).toMatchObject({ action: 'CATEGORIE_CREEE', details: { nom: 'Consoles de jeux' } });
    });

    it('doublon (casse et accents ignorés) → 409 ; nom trop court → 400', async () => {
      const res = await http().post('/admin/categories').set(as(admin)).send({ nom: 'CONSOLES DE JÉUX' }).expect(409);
      expect(res.body.message).toBe('La catégorie « Consoles de jeux » existe déjà.');
      await http().post('/admin/categories').set(as(admin)).send({ nom: 'x' }).expect(400);
      await http().post('/admin/categories').set(as(admin)).send({}).expect(400);
    });

    it('renommer garde le slug ; masquer → absente du catalogue et du dépôt ; réafficher', async () => {
      const c = (await http().get('/admin/categories').set(as(admin))).body.find(
        (x: { slug: string }) => x.slug === 'consoles-de-jeux',
      );
      const renommee = await http()
        .patch(`/admin/categories/${c.id}`)
        .set(as(admin))
        .send({ nom: 'Consoles et jeux vidéo', ordre: 3 })
        .expect(200);
      expect(renommee.body).toMatchObject({ nom: 'Consoles et jeux vidéo', slug: 'consoles-de-jeux', ordre: 3 });

      await http().patch(`/admin/categories/${c.id}`).set(as(admin)).send({ actif: false }).expect(200);
      expect((await http().get('/categories')).body.some((x: { id: string }) => x.id === c.id)).toBe(false);
      const t = await token('771111111');
      const depot = await http()
        .post('/annonces')
        .set(as(t))
        .send({ titre: 'PS5', categorieId: c.id, etat: 'NEUF', description: 'x', prix: 1000, photos: [] });
      expect(depot.status).toBe(400);

      await http().patch(`/admin/categories/${c.id}`).set(as(admin)).send({ actif: true }).expect(200);
      expect((await http().get('/categories')).body.some((x: { id: string }) => x.id === c.id)).toBe(true);
      const logs = await db.query(
        `SELECT details FROM admin_logs WHERE entite_id = $1 AND action = 'CATEGORIE_MODIFIEE'`,
        [c.id],
      );
      expect(logs[0].details).toMatchObject({
        avant: { nom: 'Consoles de jeux', ordre: 10 },
        apres: { nom: 'Consoles et jeux vidéo', ordre: 3 },
      });
    });

    it('catégorie inconnue → 404 ; valeurs invalides → 400', async () => {
      await http()
        .patch('/admin/categories/00000000-0000-4000-8000-000000000000')
        .set(as(admin))
        .send({ actif: false })
        .expect(404);
      await http().patch('/admin/categories/pas-un-id').set(as(admin)).send({ actif: false }).expect(404);
      const c = (await http().get('/admin/categories').set(as(admin))).body[0];
      await http().patch(`/admin/categories/${c.id}`).set(as(admin)).send({ ordre: 0 }).expect(400);
      await http().patch(`/admin/categories/${c.id}`).set(as(admin)).send({ actif: 'non' }).expect(400);
    });
  });

  describe('vendeurs', () => {
    it('liste : numéro masqué, nombre d’annonces, recherche par nom ou numéro complet', async () => {
      await user('772222222', 'Moussa');
      const t = await token('772222222');
      await annonceEnLigne(t);
      const res = await http().get('/admin/users?q=moussa').set(as(admin)).expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        prenom: 'Moussa',
        telephoneMasque: '+221 77 ••• •• 22',
        ville: 'Thiès',
        statut: 'ACTIF',
        annonces: { total: 1, actives: 1, enAttente: 0 },
      });
      expect(JSON.stringify(res.body)).not.toContain('772222222');
      expect((await http().get('/admin/users?q=77 222 22 22').set(as(admin))).body.items[0].prenom).toBe('Moussa');
      const tous = (await http().get('/admin/users').set(as(admin))).body.items;
      expect(tous.every((u: { prenom: string }) => !['Awa', 'Ibou'].includes(u.prenom))).toBe(true); // pas les admins
    });

    it('suspendre → plus de connexion, session ouverte refusée, annonces hors du catalogue ; réactiver → tout revient', async () => {
      const id = await user('773333333', 'Fatou');
      const t = await token('773333333');
      const a = await annonceEnLigne(t);
      expect(await auCatalogue(a.id)).toBe(true);

      const res = await http()
        .patch(`/admin/users/${id}/statut`)
        .set(as(admin))
        .send({ statut: 'SUSPENDU' })
        .expect(200);
      expect(res.body).toMatchObject({
        statut: 'SUSPENDU',
        message: expect.stringContaining('ne peut plus se connecter'),
      });
      expect(await auCatalogue(a.id)).toBe(false);
      await http().get(`/annonces/${a.id}`).expect(404);
      expect((await login('773333333')).status).toBe(403);
      await http().get('/vendeur/annonces').set(as(t)).expect(403); // jeton encore valide, refusé aussitôt
      const [log] = await db.query(`SELECT action, details FROM admin_logs WHERE entite_id = $1`, [id]);
      expect(log).toMatchObject({
        action: 'VENDEUR_SUSPENDU',
        details: { vendeur: 'Fatou Diop', telephone: '+221 77 ••• •• 33', annoncesEnLigne: 1 },
      });

      await http().patch(`/admin/users/${id}/statut`).set(as(admin)).send({ statut: 'SUSPENDU' }).expect(409);
      await http().patch(`/admin/users/${id}/statut`).set(as(admin)).send({ statut: 'ACTIF' }).expect(200);
      expect(await auCatalogue(a.id)).toBe(true);
      expect((await login('773333333')).status).toBe(200);
      await http().patch(`/admin/users/${id}/statut`).set(as(admin)).send({ statut: 'ACTIF' }).expect(409);
    });

    it('jamais un admin ; compte non vérifié : rien à suspendre ; statut inconnu → 400', async () => {
      await http().patch(`/admin/users/${admin2Id}/statut`).set(as(admin)).send({ statut: 'SUSPENDU' }).expect(403);
      await http().delete(`/admin/users/${admin2Id}`).set(as(admin)).expect(403);
      const nonVerifie = await user('774444444', 'Ndeye', 'VENDEUR', 'EN_ATTENTE_OTP');
      await http().patch(`/admin/users/${nonVerifie}/statut`).set(as(admin)).send({ statut: 'SUSPENDU' }).expect(409);
      await http()
        .patch(`/admin/users/${nonVerifie}/statut`)
        .set(as(admin))
        .send({ statut: 'EN_ATTENTE_OTP' })
        .expect(400);
      await http()
        .patch('/admin/users/00000000-0000-4000-8000-000000000000/statut')
        .set(as(admin))
        .send({ statut: 'SUSPENDU' })
        .expect(404);
    });

    it('supprimer : compte, annonces, photos (fichier compris) ; journalisé', async () => {
      const id = await user('775555555', 'Cheikh');
      const a = await annonceEnLigne(await token('775555555'));
      const fichier = join(process.env.UPLOAD_DIR!, a.publicId);
      expect(existsSync(fichier)).toBe(true);
      await http().delete(`/admin/users/${id}`).set(as(admin)).expect(204);
      expect(await db.query('SELECT 1 FROM users WHERE id = $1', [id])).toHaveLength(0);
      expect(await db.query('SELECT 1 FROM annonces WHERE id = $1', [a.id])).toHaveLength(0);
      expect(existsSync(fichier)).toBe(false);
      expect((await login('775555555')).status).toBe(401);
      const [log] = await db.query(`SELECT action, details FROM admin_logs WHERE entite_id = $1`, [id]);
      expect(log).toMatchObject({
        action: 'VENDEUR_SUPPRIME',
        details: { vendeur: 'Cheikh Diop', annoncesSupprimees: 1 },
      });
      await http().delete(`/admin/users/${id}`).set(as(admin)).expect(404);
    });

    it('réservé aux admins', async () => {
      const t = await token('772222222');
      await http().get('/admin/users').set(as(t)).expect(403);
      await http().get('/admin/users').expect(401);
    });
  });
});

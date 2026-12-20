import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

// Plus petites images valides de chaque format (octets de signature + contenu minimal).
const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fe0dd4b3f30000000049454e44ae426082',
  'hex',
);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(14),
]);

describe('Photos et annonces (e2e, US-06)', () => {
  let app: INestApplication;
  let db: DataSource;
  let categorieId: string;
  let token: string;
  let hash: string;

  const http = () => request(app.getHttpServer());
  const loginAs = async (telephone: string) => {
    await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Moussa', 'Diop', $1, $2, 'Dakar', 'ACTIF')`,
      [telephone, hash],
    );
    return (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken as string;
  };
  const upload = (buf: Buffer, name = 'photo.jpg', t = token) =>
    http().post('/uploads/photos').set('Authorization', `Bearer ${t}`).attach('photo', buf, name);
  const body = (photos: Array<{ publicId: unknown; principale?: boolean }>, over: Record<string, unknown> = {}) => ({
    titre: 'HP EliteBook 840 G6 – i5, 16 Go',
    categorieId,
    etat: 'TRES_BON_ETAT',
    description:
      'PC portable en très bon état, batterie neuve, SSD 512 Go, chargeur d’origine fourni. Vendu car changement.',
    prix: 185000,
    negociable: true,
    ville: 'Dakar',
    quartier: 'Plateau',
    telephone: '77 123 45 67',
    whatsapp: '',
    marque: 'HP',
    anneeAchat: '2022',
    photos,
    ...over,
  });
  const create = (b: object, t = token) => http().post('/annonces').set('Authorization', `Bearer ${t}`).send(b);

  beforeAll(async () => {
    hash = await bcrypt.hash('motdepasse', 4);
    await resetSchema();
    ({ app, db } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await db.query('TRUNCATE users, otp_codes, categories CASCADE');
    await seedCategories(db);
    categorieId = (await db.query(`SELECT id FROM categories WHERE slug = 'ordinateurs-portables'`))[0].id;
    token = await loginAs('771234567');
  });

  it('POST /uploads/signature : en local, le navigateur envoie à POST /uploads/photos', async () => {
    await http().post('/uploads/signature').expect(401);
    const res = await http().post('/uploads/signature').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body).toMatchObject({ provider: 'local', fileField: 'photo', maxBytes: 5 * 1024 * 1024 });
    expect(res.body.uploadUrl).toMatch(/\/uploads\/photos$/);
  });

  describe('POST /uploads/photos', () => {
    it.each([
      [JPEG, 'jpg'],
      [PNG, 'png'],
      [WEBP, 'webp'],
    ])('accepte une photo et renvoie son URL (%#)', async (buf, ext) => {
      const res = await upload(buf).expect(201);
      expect(res.body.publicId).toMatch(new RegExp(`^annonces/[0-9a-f-]{36}/[0-9a-f-]{36}\\.${ext}$`));
      expect(res.body.url).toMatch(/^http:\/\/localhost:\d+\/uploads\/annonces\//);
    });

    it('refuse un fichier qui n’est pas une image, même nommé .jpg', async () => {
      const res = await upload(Buffer.from('%PDF-1.4 faux'), 'photo.jpg').expect(400);
      expect(res.body).toMatchObject({ code: 'PHOTO_FORMAT', message: 'Format non accepté (JPEG, PNG ou WEBP).' });
    });

    it('refuse une photo de plus de 5 Mo', async () => {
      const big = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
      const res = await upload(big).expect(413);
      expect(res.body.message).toBe('Photo trop lourde (5 Mo maximum).');
    });

    it('exige une photo et une session', async () => {
      await http().post('/uploads/photos').set('Authorization', `Bearer ${token}`).expect(400);
      await http().post('/uploads/photos').attach('photo', JPEG, 'a.jpg').expect(401);
    });
  });

  describe('POST /annonces', () => {
    it('crée l’annonce en « En attente » avec ses photos dans l’ordre', async () => {
      const ids = [
        (await upload(JPEG)).body.publicId,
        (await upload(PNG)).body.publicId,
        (await upload(WEBP)).body.publicId,
      ];
      const res = await create(body(ids.map((publicId, i) => ({ publicId, principale: i === 1 })))).expect(201);
      expect(res.body).toMatchObject({
        statut: 'EN_ATTENTE',
        nouvelle: true,
        titre: 'HP EliteBook 840 G6 – i5, 16 Go',
      });
      expect(res.body.slug).toMatch(/^hp-elitebook-840-g6-i5-16-go-[0-9a-f]{6}$/);
      const [a] = await db.query(`SELECT telephone, whatsapp, annee_achat, negociable, publiee_le FROM annonces`);
      expect(a).toEqual({
        telephone: '771234567',
        whatsapp: null,
        annee_achat: 2022,
        negociable: true,
        publiee_le: null,
      });
      const photos = await db.query(`SELECT public_id, position, principale FROM photos ORDER BY position`);
      expect(photos).toEqual(ids.map((public_id, position) => ({ public_id, position, principale: position === 1 })));
    });

    it('prend la première photo comme principale si aucune n’est choisie', async () => {
      const ids = [(await upload(JPEG)).body.publicId, (await upload(PNG)).body.publicId];
      await create(body(ids.map((publicId) => ({ publicId })))).expect(201);
      expect(await db.query(`SELECT position FROM photos WHERE principale`)).toEqual([{ position: 0 }]);
    });

    it('ne crée pas de doublon quand l’envoi est rejoué avec la même référence', async () => {
      const id = (await upload(JPEG)).body.publicId;
      const b = body([{ publicId: id }], { clientRef: '3f1c2b8e-1d2a-4b6f-9c0d-123456789abc' });
      const first = await create(b).expect(201);
      const again = await create(b).expect(201);
      expect(again.body).toMatchObject({ id: first.body.id, nouvelle: false });
      expect((await db.query(`SELECT count(*)::int AS n FROM annonces`))[0].n).toBe(1);
    });

    it('refuse les photos d’un autre vendeur ou jamais envoyées', async () => {
      const autre = await loginAs('781234567');
      const sienne = (await upload(JPEG, 'a.jpg', autre)).body.publicId;
      const res = await create(body([{ publicId: sienne }])).expect(400);
      expect(res.body.errors.photos).toBe('Une photo n’a pas été reçue par le serveur : renvoyez-la.');
      const fausse = sienne.replace(/[0-9a-f-]{36}\.jpg$/, '00000000-0000-4000-8000-000000000000.jpg');
      await create(body([{ publicId: fausse }])).expect(400);
    });

    it('valide les champs comme le formulaire (messages en français, champ par champ)', async () => {
      const res = await create(
        body([], {
          titre: 'PC',
          prix: 50,
          description: 'court',
          ville: 'Paris',
          telephone: '12',
          etat: 'X',
          categorieId: 'x',
        }),
      ).expect(400);
      expect(res.body.errors).toMatchObject({
        titre: 'Le titre doit contenir au moins 5 caractères',
        prix: 'Le prix doit être d’au moins 100 FCFA',
        description: 'La description doit contenir au moins 80 caractères',
        ville: 'Choisissez une ville dans la liste',
        etat: 'Indiquez l’état du produit',
        categorieId: 'Choisissez une catégorie',
        photos: 'Ajoutez au moins une photo',
      });
      expect(res.body.errors.telephone).toMatch(/Numéro sénégalais invalide/);
    });

    it('refuse 7 photos, une photo mal formée et une catégorie désactivée', async () => {
      const id = (await upload(JPEG)).body.publicId;
      const seven = Array.from({ length: 7 }, () => ({ publicId: id }));
      expect((await create(body(seven)).expect(400)).body.errors.photos).toBe('6 photos maximum');
      expect((await create(body([{ publicId: 42 }])).expect(400)).body.errors.photos).toBe('Photo invalide');
      await db.query(`UPDATE categories SET actif = false WHERE id = $1`, [categorieId]);
      expect((await create(body([{ publicId: id }])).expect(400)).body.errors.categorieId).toBe(
        'Choisissez une catégorie dans la liste',
      );
    });

    it('exige une session', async () => {
      await http().post('/annonces').send({}).expect(401);
    });
  });

  describe('GET /vendeur/annonces', () => {
    it('liste seulement mes annonces, avec la photo principale choisie (pas forcément la première)', async () => {
      const ids = [(await upload(JPEG)).body.publicId, (await upload(PNG)).body.publicId];
      await create(body(ids.map((publicId, i) => ({ publicId, principale: i === 1 })))).expect(201);
      const autre = await loginAs('781234567');
      const sienne = (await upload(JPEG, 'b.jpg', autre)).body.publicId;
      await create(body([{ publicId: sienne }], { titre: 'Imprimante Canon Pixma' }), autre).expect(201);

      const res = await http().get('/vendeur/annonces').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({
        titre: 'HP EliteBook 840 G6 – i5, 16 Go',
        statut: 'EN_ATTENTE',
        nbPhotos: 2,
        prix: 185000,
      });
      expect(res.body[0].photo).toContain(ids[1]);
      expect(res.body[0].thumb).toBe(res.body[0].photo); // stockage local : recadrage 4:3 fait par le site
    });
  });

  describe('US-09 · GET /vendeur/annonces/:id et PATCH /annonces/:id', () => {
    let id: string;
    let photoIds: string[];
    const patch = (b: object, annonce = id, t = token) =>
      http().patch(`/annonces/${annonce}`).set('Authorization', `Bearer ${t}`).send(b);
    const detail = (annonce = id, t = token) =>
      http().get(`/vendeur/annonces/${annonce}`).set('Authorization', `Bearer ${t}`);
    const setStatut = (statut: string, motif: string | null = null) =>
      db.query(`UPDATE annonces SET statut = $2, motif_rejet = $3 WHERE id = $1`, [id, statut, motif]);
    const row = async () => (await db.query(`SELECT * FROM annonces WHERE id = $1`, [id]))[0];

    beforeEach(async () => {
      photoIds = [(await upload(JPEG)).body.publicId, (await upload(PNG)).body.publicId];
      id = (await create(body(photoIds.map((publicId) => ({ publicId })))).expect(201)).body.id;
    });

    it('GET : détail complet pour le formulaire, téléphone et photos compris', async () => {
      const res = await detail().expect(200);
      expect(res.body).toMatchObject({
        id,
        titre: 'HP EliteBook 840 G6 – i5, 16 Go',
        categorie: { id: categorieId, slug: 'ordinateurs-portables' },
        etat: 'TRES_BON_ETAT',
        prix: 185000,
        negociable: true,
        ville: 'Dakar',
        quartier: 'Plateau',
        telephone: '771234567',
        whatsapp: null,
        marque: 'HP',
        anneeAchat: 2022,
        statut: 'EN_ATTENTE',
        motifRejet: null,
      });
      expect(res.body.photos).toEqual([
        expect.objectContaining({ publicId: photoIds[0], position: 0, principale: true }),
        expect.objectContaining({ publicId: photoIds[1], position: 1, principale: false }),
      ]);
      expect(res.body.photos[0].thumb).toBe(res.body.photos[0].url);
    });

    it('GET : 403 pour l’annonce d’un autre vendeur, 404 inconnue ou mal formée, 401 sans session', async () => {
      const autre = await loginAs('781234567');
      expect((await detail(id, autre).expect(403)).body.code).toBe('ANNONCE_FORBIDDEN');
      expect((await detail('00000000-0000-4000-8000-000000000000').expect(404)).body).toMatchObject({
        code: 'ANNONCE_NOT_FOUND',
        message: 'Annonce introuvable.',
      });
      await detail('pas-un-uuid').expect(404);
      await http().get(`/vendeur/annonces/${id}`).expect(401);
    });

    it('PATCH : une annonce active modifiée repasse « En attente », seuls les champs envoyés changent', async () => {
      await setStatut('ACTIVE');
      const res = await patch({ prix: 170000, negociable: false }).expect(200);
      expect(res.body).toMatchObject({ statut: 'EN_ATTENTE', prix: 170000, negociable: false, quartier: 'Plateau' });
      expect(res.body.photos).toHaveLength(2);
      const a = await row();
      expect(a).toMatchObject({ statut: 'EN_ATTENTE', prix: 170000, titre: 'HP EliteBook 840 G6 – i5, 16 Go' });
    });

    it('PATCH : une annonce rejetée corrigée repasse en modération, motif de rejet effacé', async () => {
      await setStatut('REJETEE', 'Photos floues');
      const res = await patch({
        description: 'Nouvelle description, photos refaites à la lumière du jour, PC nettoyé et testé, batterie 4 h.',
      }).expect(200);
      expect(res.body).toMatchObject({ statut: 'EN_ATTENTE', motifRejet: null });
    });

    it('PATCH : nouveau titre → nouveau slug (même suffixe) ; champs facultatifs effacés avec ""', async () => {
      const avant = (await row()).slug as string;
      await patch({ whatsapp: '78 765 43 21', titre: 'HP EliteBook 850 G7' }).expect(200);
      let a = await row();
      expect(a.whatsapp).toBe('787654321');
      expect(a.slug).toBe(`hp-elitebook-850-g7-${avant.split('-').pop()}`);
      await patch({ whatsapp: '', marque: null }).expect(200);
      a = await row();
      expect(a).toMatchObject({ whatsapp: null, marque: null, annee_achat: 2022 });
    });

    it('PATCH : les photos envoyées remplacent les anciennes (on peut en garder, en ajouter, changer la principale)', async () => {
      const nouvelle = (await upload(WEBP)).body.publicId;
      const res = await patch({
        photos: [{ publicId: nouvelle, principale: true }, { publicId: photoIds[1] }],
      }).expect(200);
      expect(res.body.photos.map((p: { publicId: string; principale: boolean }) => [p.publicId, p.principale])).toEqual(
        [
          [nouvelle, true],
          [photoIds[1], false],
        ],
      );
      expect(await db.query(`SELECT count(*)::int AS n FROM photos WHERE annonce_id = $1`, [id])).toEqual([{ n: 2 }]);
    });

    it('PATCH : une photo invalide n’applique rien (transaction)', async () => {
      await setStatut('ACTIVE');
      const autre = await loginAs('781234567');
      const sienne = (await upload(JPEG, 'b.jpg', autre)).body.publicId;
      const res = await patch({ prix: 1000, photos: [{ publicId: sienne }] }).expect(400);
      expect(res.body.errors.photos).toBe('Une photo n’a pas été reçue par le serveur : renvoyez-la.');
      expect(await row()).toMatchObject({ statut: 'ACTIVE', prix: 185000 });
      expect(await db.query(`SELECT public_id FROM photos WHERE annonce_id = $1 ORDER BY position`, [id])).toEqual(
        photoIds.map((public_id) => ({ public_id })),
      );
    });

    it('PATCH : 403 autre vendeur, 409 annonce vendue, 404 inconnue, 401 sans session', async () => {
      const autre = await loginAs('781234567');
      expect((await patch({ prix: 1000 }, id, autre).expect(403)).body.message).toBe(
        'Vous ne pouvez modifier que vos propres annonces.',
      );
      await setStatut('VENDUE');
      expect((await patch({ prix: 1000 }).expect(409)).body).toMatchObject({
        code: 'ANNONCE_VENDUE',
        message: 'Une annonce vendue ne peut plus être modifiée.',
      });
      expect((await row()).prix).toBe(185000);
      await patch({ prix: 1000 }, '00000000-0000-4000-8000-000000000000').expect(404);
      await http().patch(`/annonces/${id}`).send({ prix: 1000 }).expect(401);
    });

    it('PATCH : 400 en français (prix négatif, 0 ou 7 photos, corps vide), statut non modifiable', async () => {
      expect((await patch({ prix: -5 }).expect(400)).body.errors.prix).toBe('Le prix doit être d’au moins 100 FCFA');
      expect((await patch({ photos: [] }).expect(400)).body.errors.photos).toBe('Ajoutez au moins une photo');
      const sept = Array.from({ length: 7 }, () => ({ publicId: photoIds[0] }));
      expect((await patch({ photos: sept }).expect(400)).body.errors.photos).toBe('6 photos maximum');
      expect((await patch({}).expect(400)).body).toMatchObject({
        code: 'ANNONCE_EMPTY_UPDATE',
        message: 'Aucune modification envoyée.',
      });
      // Un vendeur ne peut pas se publier lui-même.
      expect((await patch({ statut: 'ACTIVE' }).expect(400)).body.errors.statut).toBe('Champ non autorisé');
      expect(
        (await patch({ clientRef: '3f1c2b8e-1d2a-4b6f-9c0d-123456789abc' }).expect(400)).body.errors.clientRef,
      ).toBe('Champ non autorisé');
      expect((await row()).statut).toBe('EN_ATTENTE');
    });
  });
});

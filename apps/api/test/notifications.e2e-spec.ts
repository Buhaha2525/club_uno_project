import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { DomainEvents } from '../src/common/events/domain-events';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, FakeMail, FakeSms, resetSchema } from './app.factory';

/** Notification du vendeur après modération (US-21). */
describe('Notifications de modération (e2e, US-21)', () => {
  let app: INestApplication;
  let db: DataSource;
  let sms: FakeSms;
  let mail: FakeMail;
  let events: DomainEvents;
  let admin: string;
  const http = () => request(app.getHttpServer());

  const user = async (telephone: string, prenom: string, role = 'VENDEUR', email: string | null = null) => {
    const hash = await bcrypt.hash('motdepasse', 4);
    const [{ id }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut, role, email)
       VALUES ($1, 'Fall', $2, $3, 'Dakar', 'ACTIF', $4, $5) RETURNING id`,
      [prenom, telephone, hash, role, email],
    );
    const token = (await http().post('/auth/login').send({ telephone, password: 'motdepasse' }).expect(200)).body
      .accessToken;
    return { id: id as string, token: token as string };
  };
  let n = 0;
  const enAttente = async (vendeurId: string, titre = 'HP EliteBook 840 G6 – i5, 16 Go, SSD 512') => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone)
       SELECT $1, $2, c.id, $3, 'Description.', 'BON_ETAT', 185000, 'Dakar', 'Plateau', '781112233'
         FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [`a-${n}`, vendeurId, titre],
    );
    return id as string;
  };
  const moderer = async (id: string, action: 'valider' | 'rejeter', motif?: string) => {
    const res = await http()
      .post(`/admin/annonces/${id}/${action}`)
      .set('Authorization', `Bearer ${admin}`)
      .send(motif ? { motif } : {});
    await events.apaiser(); // l'envoi se fait en arrière-plan, après la réponse
    return res;
  };

  let moussa: { id: string };
  let fatou: { id: string };
  beforeAll(async () => {
    await resetSchema();
    ({ app, db, sms, mail, events } = await createTestApp());
    await seedCategories(db);
    moussa = await user('771234567', 'Moussa', 'VENDEUR', 'moussa@exemple.sn');
    fatou = await user('761234567', 'Fatou'); // sans email
    admin = (await user('701234567', 'Awa', 'ADMIN')).token;
  });
  afterAll(async () => app?.close());
  beforeEach(() => {
    sms.sent = [];
    mail.sent = [];
  });

  it('validation → SMS au numéro du compte avec le lien de la fiche (1 SMS), et email « Bonjour Moussa, »', async () => {
    const id = await enAttente(moussa.id);
    await moderer(id, 'valider').then((r) => expect(r.status).toBe(200));
    expect(sms.sent).toHaveLength(1);
    const { telephone, text } = sms.sent[0];
    expect(telephone).toBe('771234567'); // numéro du compte vérifié par SMS, pas celui de l'annonce
    expect(text).toMatch(
      new RegExp(
        `^SecondTech Sn : votre annonce "HP EliteBook 840 G6 - i5, 16 Go, SSD 512" est en ligne\\. https?://\\S+/annonce/${id}$`,
      ),
    );
    expect(text.length).toBeLessThanOrEqual(160);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: 'moussa@exemple.sn', sujet: expect.stringContaining('est en ligne') });
    expect(mail.sent[0].texte).toMatch(/^Bonjour Moussa,/);
  });

  it('rejet → SMS avec le motif ; vendeur sans email : SMS seulement', async () => {
    const id = await enAttente(fatou.id, 'Souris sans fil');
    await moderer(id, 'rejeter', 'Photos floues ou absentes');
    expect(sms.sent).toEqual([
      {
        telephone: '761234567',
        text: 'SecondTech Sn : votre annonce "Souris sans fil" a été refusée. Motif : Photos floues ou absentes. Modifiez-la depuis votre espace vendeur.',
      },
    ]);
    expect(mail.sent).toEqual([]);
  });

  it('fournisseur SMS en panne → la modération réussit quand même (le SMS est réessayé plus tard)', async () => {
    const id = await enAttente(moussa.id);
    sms.failNext = true;
    mail.failNext = true;
    const res = await moderer(id, 'valider');
    expect(res.status).toBe(200);
    expect(res.body.statut).toBe('ACTIVE');
    expect(sms.sent).toEqual([]); // premier essai en échec ; nouvel essai planifié dans 30 s
    const [a] = await db.query('SELECT statut FROM annonces WHERE id = $1', [id]);
    expect(a.statut).toBe('ACTIVE');
  });

  it('une annonce déjà traitée (409) ne renvoie pas de notification', async () => {
    const id = await enAttente(moussa.id);
    await moderer(id, 'valider');
    sms.sent = [];
    const res = await moderer(id, 'rejeter', 'Doublon');
    expect(res.status).toBe(409);
    expect(sms.sent).toEqual([]);
  });
});

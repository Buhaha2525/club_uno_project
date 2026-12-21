import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Role, UserStatut } from '../src/common/enums';
import { FakeSms, createTestApp, resetSchema } from './app.factory';

describe('Connexion & guards (e2e, US-03)', () => {
  let app: INestApplication;
  let db: DataSource;
  let sms: FakeSms;
  let hash: string;

  const http = () => request(app.getHttpServer());
  const login = (telephone = '77 123 45 67', password = 'motdepasse') =>
    http().post('/auth/login').send({ telephone, password });
  const insertUser = async (telephone: string, statut: UserStatut, role = Role.VENDEUR): Promise<string> => {
    const [row] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, role, statut)
       VALUES ('Moussa', 'Diop', $1, $2, 'Dakar', $3, $4) RETURNING id`,
      [telephone, hash, role, statut],
    );
    return row.id;
  };
  const tokenOf = async (telephone: string) => (await login(telephone).expect(200)).body.accessToken as string;

  beforeAll(async () => {
    hash = await bcrypt.hash('motdepasse', 4);
    await resetSchema();
    ({ app, db, sms } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await db.query('TRUNCATE users, otp_codes CASCADE');
    sms.sent = [];
  });

  describe('POST /auth/login', () => {
    it('connecte un vendeur actif : JWT 24 h + prénom + rôle', async () => {
      await insertUser('771234567', UserStatut.ACTIF);
      const res = await login('+221 77 123 45 67').expect(200);
      const payload = new JwtService().decode(res.body.accessToken);
      expect(payload.exp - payload.iat).toBe(24 * 3600);
      expect(res.body.user).toMatchObject({ prenom: 'Moussa', role: Role.VENDEUR });
      expect(JSON.stringify(res.body)).not.toMatch(/password|\$2b\$/);
    });

    it('même 401 pour un mauvais mot de passe et un numéro inconnu', async () => {
      await insertUser('771234567', UserStatut.ACTIF);
      const wrong = await login('77 123 45 67', 'pas-le-bon').expect(401);
      const unknown = await login('78 000 00 00').expect(401);
      expect(wrong.body.message).toBe('Numéro ou mot de passe incorrect');
      expect(unknown.body).toEqual(wrong.body);
    });

    it('refuse un compte suspendu (403)', async () => {
      await insertUser('771234567', UserStatut.SUSPENDU);
      const res = await login().expect(403);
      expect(res.body).toMatchObject({ code: 'ACCOUNT_SUSPENDED', message: 'Compte suspendu. Contactez le support.' });
    });

    it('renvoie OTP_REQUIRED et un nouveau code si le numéro n’a jamais été vérifié', async () => {
      await insertUser('771234567', UserStatut.EN_ATTENTE_OTP);
      const res = await login().expect(403);
      expect(res.body).toMatchObject({
        code: 'OTP_REQUIRED',
        telephone: '771234567',
        telephoneMasque: '+221 77 ••• •• 67',
      });
      expect(sms.sent).toHaveLength(1);
      // Le code reçu permet ensuite de finir la vérification puis de se connecter
      await http().post('/auth/verify-otp').send({ telephone: '771234567', code: sms.lastCode() }).expect(200);
      await login().expect(200);
    });

    it('valide les champs (400)', async () => {
      const res = await http().post('/auth/login').send({ telephone: '12', password: '' }).expect(400);
      expect(Object.keys(res.body.errors).sort()).toEqual(['password', 'telephone']);
    });
  });

  describe('GET /auth/me', () => {
    it('renvoie le profil avec un jeton valide', async () => {
      await insertUser('771234567', UserStatut.ACTIF);
      const token = await tokenOf('771234567');
      const res = await http().get('/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toMatchObject({ prenom: 'Moussa', role: Role.VENDEUR, telephoneMasque: '+221 77 ••• •• 67' });
    });

    it('401 AUTH_REQUIRED sans jeton', async () => {
      expect((await http().get('/auth/me').expect(401)).body.code).toBe('AUTH_REQUIRED');
    });

    it('401 SESSION_EXPIRED avec un jeton expiré', async () => {
      const id = await insertUser('771234567', UserStatut.ACTIF);
      const expired = new JwtService({ secret: process.env.JWT_SECRET ?? 'dev-secret-a-changer-en-production' }).sign(
        { sub: id, role: Role.VENDEUR },
        { expiresIn: -1 },
      );
      const res = await http().get('/auth/me').set('Authorization', `Bearer ${expired}`).expect(401);
      expect(res.body).toMatchObject({ code: 'SESSION_EXPIRED', message: 'Votre session a expiré. Reconnectez-vous.' });
    });

    it('403 dès qu’un compte connecté est suspendu', async () => {
      const id = await insertUser('771234567', UserStatut.ACTIF);
      const token = await tokenOf('771234567');
      await db.query(`UPDATE users SET statut = 'SUSPENDU' WHERE id = $1`, [id]);
      expect((await http().get('/auth/me').set('Authorization', `Bearer ${token}`).expect(403)).body.code).toBe(
        'ACCOUNT_SUSPENDED',
      );
    });
  });

  describe('GET /admin/stats', () => {
    it('403 avec un jeton vendeur', async () => {
      await insertUser('771234567', UserStatut.ACTIF);
      const token = await tokenOf('771234567');
      const res = await http().get('/admin/stats').set('Authorization', `Bearer ${token}`).expect(403);
      expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('401 sans jeton', async () => {
      await http().get('/admin/stats').expect(401);
    });

    it('200 pour un administrateur', async () => {
      await insertUser('770000000', UserStatut.ACTIF, Role.ADMIN);
      await insertUser('771234567', UserStatut.ACTIF);
      await insertUser('781234567', UserStatut.EN_ATTENTE_OTP);
      const token = await tokenOf('770000000');
      const res = await http().get('/admin/stats').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toEqual({
        vendeurs: { total: 2, actifs: 1, enAttenteVerification: 1, suspendus: 0 },
        annonces: { enAttente: 0, actives: 0, vendues: 0, archivees: 0, rejetees: 0, vuesTotal: 0 },
      });
    });
  });
});

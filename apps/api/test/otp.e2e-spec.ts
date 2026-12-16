import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { UserStatut } from '../src/common/enums';
import { createTestApp, FakeClock, FakeSms, resetSchema } from './app.factory';

/**
 * US-02 — Vérification du numéro par code SMS (tests de bout en bout sur PostgreSQL).
 * SMS et horloge sont simulés pour lire le code et faire passer le temps.
 */
describe('Vérification OTP (e2e)', () => {
  let app: INestApplication;
  let sms: FakeSms;
  let clock: FakeClock;
  let db: DataSource;

  const http = () => request(app.getHttpServer());
  const register = (telephone = '77 123 45 67') =>
    http()
      .post('/auth/register')
      .send({ prenom: 'Moussa', nom: 'Diop', telephone, password: 'motdepasse', ville: 'Dakar' });
  const verify = (code: string, telephone = '+221 77 123 45 67') =>
    http().post('/auth/verify-otp').send({ telephone, code });
  const resend = (telephone = '771234567') => http().post('/auth/resend-otp').send({ telephone });
  const statut = async () => (await db.query(`SELECT statut FROM users WHERE telephone = '771234567'`))[0]?.statut;
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  beforeAll(async () => {
    await resetSchema();
    ({ app, sms, clock, db } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await db.query('TRUNCATE users, otp_codes CASCADE');
    sms.sent = [];
    sms.failNext = false;
  });

  it('envoie le SMS attendu à l’inscription, au format international', async () => {
    await register().expect(201);
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].telephone).toBe('771234567');
    expect(sms.sent[0].text).toMatch(
      /^SecondTech Sn : votre code de vérification est \d{6}\. Il expire dans 5 minutes\.$/,
    );
  });

  it('ne stocke jamais le code en clair', async () => {
    await register().expect(201);
    const [row] = await db.query('SELECT code_hash FROM otp_codes');
    expect(row.code_hash).toMatch(/^\$2b\$/);
    expect(row.code_hash).not.toContain(sms.lastCode());
  });

  it('laisse le compte inactif tant que le code n’est pas saisi', async () => {
    await register().expect(201);
    expect(await statut()).toBe(UserStatut.EN_ATTENTE_OTP);
  });

  it('active le compte et renvoie un JWT valable 24 h avec le bon code', async () => {
    await register().expect(201);
    const res = await verify(sms.lastCode()).expect(200);
    expect(await statut()).toBe(UserStatut.ACTIF);
    const payload = app.get(JwtService).verify(res.body.accessToken);
    expect(payload.exp - payload.iat).toBe(86_400);
    expect(res.body.user).toMatchObject({ prenom: 'Moussa', role: 'VENDEUR' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|telephone/);
  });

  it('compte les essais : « 4 essais restants », puis bloque au 5e', async () => {
    await register().expect(201);
    const good = sms.lastCode();
    const messages: string[] = [];
    for (let i = 0; i < 5; i++) messages.push((await verify(wrong(good)).expect(400)).body.message);
    expect(messages).toEqual([
      'Code incorrect — 4 essais restants',
      'Code incorrect — 3 essais restants',
      'Code incorrect — 2 essais restants',
      'Code incorrect — 1 essai restant',
      'Code incorrect. Nombre d’essais atteint : demandez un nouveau code.',
    ]);
    // Même le bon code est refusé après 5 échecs.
    expect((await verify(good).expect(400)).body.message).toBe('Trop d’essais incorrects. Demandez un nouveau code.');
    expect(await statut()).toBe(UserStatut.EN_ATTENTE_OTP);
  });

  it('refuse un code expiré après 5 minutes', async () => {
    await register().expect(201);
    clock.advance(6 * 60_000);
    expect((await verify(sms.lastCode()).expect(400)).body.message).toBe('Code expiré. Demandez un nouveau code.');
  });

  it('accepte encore le code juste avant 5 minutes', async () => {
    await register().expect(201);
    clock.advance(4 * 60_000 + 59_000);
    await verify(sms.lastCode()).expect(200);
  });

  it('un code ne sert qu’une fois', async () => {
    await register().expect(201);
    const code = sms.lastCode();
    await verify(code).expect(200);
    await verify(code).expect(409);
  });

  it('le renvoi invalide l’ancien code', async () => {
    await register().expect(201);
    const old = sms.lastCode();
    clock.advance(46_000);
    await resend().expect(200);
    const fresh = sms.lastCode();
    if (old !== fresh) await verify(old).expect(400);
    await verify(fresh).expect(200);
  });

  it('impose 45 s entre deux renvois (429 avec le délai restant)', async () => {
    await register().expect(201);
    clock.advance(10_000);
    const res = await resend().expect(429);
    expect(res.body).toMatchObject({
      message: 'Patientez 35 s avant de demander un nouveau code.',
      retryAfterSeconds: 35,
    });
    clock.advance(35_000);
    await resend().expect(200);
  });

  it('limite à 5 codes par numéro et par heure : le 6e est refusé (429)', async () => {
    await register().expect(201);
    for (let i = 0; i < 4; i++) {
      clock.advance(46_000);
      await resend().expect(200);
    }
    expect(sms.sent).toHaveLength(5);
    clock.advance(46_000);
    const res = await resend().expect(429);
    expect(res.body.message).toBe('Trop de codes demandés pour ce numéro. Réessayez dans une heure.');
    expect(sms.sent).toHaveLength(5);
    // Une heure après le premier envoi, un nouveau code est de nouveau possible.
    clock.advance(60 * 60_000);
    await resend().expect(200);
  });

  it('la limite horaire s’applique aussi aux réinscriptions répétées', async () => {
    for (let i = 0; i < 5; i++) await register().expect(201);
    await register().expect(429);
  });

  it('ne révèle pas si un numéro est inscrit lors du renvoi', async () => {
    const inconnu = await resend('70 000 00 00').expect(200);
    await register().expect(201);
    await verify(sms.lastCode()).expect(200);
    const verifie = await resend().expect(200);
    expect(inconnu.body.message).toBe(verifie.body.message);
    expect(sms.sent).toHaveLength(1);
  });

  it('répond comme un code expiré pour un numéro inconnu', async () => {
    expect((await verify('123456', '70 000 00 00').expect(400)).body.message).toBe(
      'Code expiré. Demandez un nouveau code.',
    );
  });

  it('renvoie 503 si le fournisseur SMS échoue, et le code non reçu est invalidé', async () => {
    sms.failNext = true;
    const res = await register().expect(503);
    expect(res.body.message).toBe('L’envoi du SMS a échoué. Réessayez dans quelques instants.');
    const rows = await db.query('SELECT utilise FROM otp_codes');
    expect(rows).toEqual([{ utilise: true }]);
  });

  it.each([
    [{ telephone: '771234567', code: '12345' }, 'code', 'Le code contient 6 chiffres'],
    [{ telephone: '771234567', code: 'abcdef' }, 'code', 'Le code contient 6 chiffres'],
    [{ telephone: '79 123 45 67', code: '123456' }, 'telephone', 'Numéro sénégalais invalide'],
  ])('valide le format de la requête %#', async (body, field, msg) => {
    const res = await http().post('/auth/verify-otp').send(body).expect(400);
    expect(res.body.errors[field]).toContain(msg);
  });

  it('résiste aux essais simultanés (jamais plus de 5 comptés)', async () => {
    await register().expect(201);
    const bad = wrong(sms.lastCode());
    await Promise.all(Array.from({ length: 12 }, () => verify(bad)));
    const [row] = await db.query('SELECT essais FROM otp_codes WHERE utilise = false');
    expect(row.essais).toBeLessThanOrEqual(5);
  });
});

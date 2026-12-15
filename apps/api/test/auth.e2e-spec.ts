import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { buildValidationPipe } from '../src/common/validation.pipe';
import { databaseOptions } from '../src/config/database';
import { UserStatut } from '../src/common/enums';
import { AuthModule } from '../src/modules/auth/auth.module';

/**
 * Tests de bout en bout sur une vraie base PostgreSQL.
 * Base : DATABASE_URL_TEST (voir .env.example) — elle est vidée avant chaque test.
 */
const url = process.env.DATABASE_URL_TEST ?? 'postgres://secondtech:secondtech@localhost:5432/secondtech_test';

describe('POST /auth/register (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;

  const body = (over: Record<string, unknown> = {}) => ({
    prenom: 'Moussa',
    nom: 'Diop',
    telephone: '77 123 45 67',
    email: 'moussa@exemple.sn',
    password: 'motdepasse',
    ville: 'Dakar',
    ...over,
  });
  const post = (b: object) => request(app.getHttpServer()).post('/auth/register').send(b);

  beforeAll(async () => {
    const setup = new DataSource({ ...databaseOptions(url) });
    await setup.initialize();
    await setup.query('DROP TABLE IF EXISTS users, migrations CASCADE');
    await setup.query('DROP TYPE IF EXISTS user_statut_enum, user_role_enum');
    await setup.runMigrations();
    await setup.destroy();

    const moduleRef = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot(databaseOptions(url)), AuthModule],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
    db = app.get(DataSource);
  });

  afterAll(async () => app?.close());
  beforeEach(async () => db.query('TRUNCATE users'));

  it.each(['77 123 45 67', '+221 78 123 45 67', '00221701234567'])('accepte le numéro « %s »', async (telephone) => {
    const res = await post(body({ telephone })).expect(201);
    expect(res.body.telephone).toMatch(/^(7[05678]|33)\d{7}$/);
  });

  it.each(['79 123 45 67', '+33 6 12 34 56 78', '12345'])(
    'refuse le numéro « %s » avec un message sous le champ',
    async (telephone) => {
      const res = await post(body({ telephone })).expect(400);
      expect(res.body.errors.telephone).toContain('Numéro sénégalais invalide');
    },
  );

  it('stocke le numéro normalisé, le mot de passe haché bcrypt et le statut EN_ATTENTE_OTP', async () => {
    await post(body({ telephone: '+221 77 123 45 67' })).expect(201);
    const [row] = await db.query('SELECT telephone, password_hash, statut, email FROM users');
    expect(row.telephone).toBe('771234567');
    expect(row.password_hash).toMatch(/^\$2b\$/);
    expect(row.password_hash).not.toContain('motdepasse');
    expect(row.statut).toBe(UserStatut.EN_ATTENTE_OTP);
    expect(row.email).toBe('moussa@exemple.sn');
  });

  it('accepte une inscription sans email', async () => {
    await post(body({ email: '' })).expect(201);
    const [row] = await db.query('SELECT email FROM users');
    expect(row.email).toBeNull();
  });

  it('refuse un numéro déjà vérifié (409)', async () => {
    await post(body()).expect(201);
    await db.query(`UPDATE users SET statut = 'ACTIF'`);
    const res = await post(body({ telephone: '+221771234567' })).expect(409);
    expect(res.body.message).toBe('Ce numéro est déjà associé à un compte. Connectez-vous.');
    expect(res.body.errors.telephone).toBeDefined();
  });

  it('met à jour un compte jamais vérifié au lieu de créer un doublon', async () => {
    await post(body()).expect(201);
    await post(body({ prenom: 'Awa' })).expect(201);
    const rows = await db.query('SELECT prenom FROM users');
    expect(rows).toEqual([{ prenom: 'Awa' }]);
  });

  it('renvoie un message en français pour chaque champ invalide', async () => {
    const res = await post({ telephone: '77 123 45 67', password: 'court', email: 'pas-un-email' }).expect(400);
    expect(res.body.errors).toMatchObject({
      prenom: 'Le prénom est obligatoire',
      nom: 'Le nom est obligatoire',
      password: 'Le mot de passe doit contenir au moins 8 caractères',
      email: 'Adresse email invalide',
      ville: 'Choisissez une ville dans la liste',
    });
  });

  it('refuse les champs inconnus (ex. tentative de se donner le rôle admin)', async () => {
    const res = await post(body({ role: 'ADMIN' })).expect(400);
    expect(res.body.errors.role).toBeDefined();
  });

  it('ne renvoie jamais le mot de passe ni son hash', async () => {
    const res = await post(body()).expect(201);
    expect(JSON.stringify(res.body)).not.toMatch(/password|motdepasse|\$2b\$/);
  });
});

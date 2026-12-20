import request from 'supertest';
import { createTestApp, resetSchema } from './app.factory';

/** Limites par adresse IP sur /auth (protection contre les robots, en plus des limites par numéro). */
describe('Limitation par adresse IP (e2e)', () => {
  const saved = { ...process.env };
  afterAll(() => {
    process.env = saved;
  });

  it('bloque au-delà de AUTH_RATE_LIMIT_PER_MINUTE requêtes par minute', async () => {
    await resetSchema();
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '3';
    const { app } = await createTestApp();
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      codes.push(
        (await request(app.getHttpServer()).post('/auth/verify-otp').send({ telephone: '771234567', code: '123456' }))
          .status,
      );
    }
    expect(codes).toEqual([400, 400, 400, 429]);
    await app.close();
  });

  it('limite le renvoi de code à RESEND_RATE_LIMIT_PER_MINUTE par minute', async () => {
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '100';
    process.env.RESEND_RATE_LIMIT_PER_MINUTE = '2';
    const { app } = await createTestApp();
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) {
      codes.push((await request(app.getHttpServer()).post('/auth/resend-otp').send({ telephone: '700000000' })).status);
    }
    expect(codes).toEqual([200, 200, 429]);
    await app.close();
  });

  it('limite les tentatives de connexion à LOGIN_RATE_LIMIT_PER_MINUTE par IP', async () => {
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '100';
    process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '10';
    const { app } = await createTestApp();
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ telephone: '770000000', password: 'x' });
      codes.push(res.status);
    }
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes[10]).toBe(429);
    await app.close();
  });
});

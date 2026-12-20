import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupSwagger } from '../src/config/swagger';
import { createTestApp, resetSchema } from './app.factory';

describe('Plateforme (e2e, T-02)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    await resetSchema();
    ({ app } = await createTestApp({ beforeInit: setupSwagger }));
  });
  afterAll(async () => app?.close());

  it('GET /health : API et base OK', async () => {
    expect((await request(app.getHttpServer()).get('/health').expect(200)).body).toEqual({
      status: 'ok',
      database: 'ok',
    });
  });

  it('GET /docs : Swagger liste toutes les routes, avec le jeton sur les routes protégées', async () => {
    await request(app.getHttpServer()).get('/docs').expect(200);
    const doc = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body;
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/auth/register', '/auth/login', '/auth/me', '/admin/stats', '/categories', '/health']),
    );
    expect(doc.paths['/auth/me'].get.security).toEqual([{ bearer: [] }]);
    expect(doc.paths['/categories'].get.security).toBeUndefined();
  });

  it('GET /docs : routes des annonces (US-09) avec leurs réponses d’erreur', async () => {
    const doc = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body;
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/annonces', '/annonces/{id}', '/vendeur/annonces', '/vendeur/annonces/{id}']),
    );
    const patch = doc.paths['/annonces/{id}'].patch;
    expect(patch.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(patch.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '403', '404', '409']));
    expect(patch.requestBody.content['application/json'].schema.$ref).toMatch(/UpdateAnnonceDto$/);
    expect(doc.paths['/vendeur/annonces/{id}'].get.responses['200'].content['application/json'].schema.$ref).toMatch(
      /AnnonceDetailDto$/,
    );
  });
});

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Lien de partage avec aperçu (US-16) : GET /partage/annonce/:id. */
describe('Partage avec aperçu (e2e, US-16)', () => {
  let app: INestApplication;
  let db: DataSource;
  let vendeurId: string;
  const saved = { web: process.env.WEB_PUBLIC_URL, api: process.env.API_PUBLIC_URL };
  const WHATSAPP_UA = 'WhatsApp/2.23.20.0 A';
  const page = (id: string) =>
    request(app.getHttpServer()).get(`/partage/annonce/${id}`).set('User-Agent', WHATSAPP_UA);
  const meta = (htmlText: string, prop: string) =>
    new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`).exec(htmlText)?.[1];

  let n = 0;
  const annonce = async (o: { statut?: string; titre?: string; description?: string; photo?: boolean } = {}) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, negociable, ville, quartier, telephone, statut, publiee_le)
       SELECT $1, $2, c.id, $3, $4, 'TRES_BON_ETAT', 185000, true, 'Dakar', 'Plateau', '771112233', $5::annonce_statut_enum, now()
         FROM categories c WHERE c.slug = 'ordinateurs-portables' RETURNING id`,
      [
        `hp-elitebook-840-g6-${n}`,
        vendeurId,
        o.titre ?? 'HP EliteBook 840 G6',
        o.description ??
          'Ordinateur professionnel en très bon état, batterie 4 h, chargeur fourni. Visible à Dakar Plateau.',
        o.statut ?? 'ACTIVE',
      ],
    );
    if (o.photo !== false)
      await db.query(
        `INSERT INTO photos (annonce_id, url, public_id, position, principale) VALUES
          ($1, 'https://res.cloudinary.com/secondtech/image/upload/f_auto,q_auto/v1766/secondtech/annonces/u/b', 'b', 1, true),
          ($1, 'https://res.cloudinary.com/secondtech/image/upload/f_auto,q_auto/v1765/secondtech/annonces/u/a', 'a', 0, false)`,
        [id],
      );
    return id as string;
  };

  beforeAll(async () => {
    process.env.WEB_PUBLIC_URL = 'https://secondtech.sn';
    process.env.API_PUBLIC_URL = 'https://api.secondtech.sn';
    await resetSchema();
    ({ app, db } = await createTestApp());
    await seedCategories(db);
    [{ id: vendeurId }] = await db.query(
      `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Moussa', 'Diop', '771112233', 'x', 'Dakar', 'ACTIF') RETURNING id`,
    );
  });
  afterAll(async () => {
    await app?.close();
    for (const [k, v] of [
      ['WEB_PUBLIC_URL', saved.web],
      ['API_PUBLIC_URL', saved.api],
    ] as const)
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });

  it('annonce en ligne : balises Open Graph (photo 1200×630, titre + prix) puis redirection vers la fiche', async () => {
    const id = await annonce();
    const res = await page(id).expect(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    const h = res.text;
    expect(meta(h, 'og:title')).toBe('HP EliteBook 840 G6 – 185 000 FCFA');
    expect(meta(h, 'og:description')).toBe(
      'Très bon état · Dakar · Prix négociable — Ordinateur professionnel en très bon état, batterie 4 h, chargeur fourni. Visible à Dakar Plateau.',
    );
    expect(meta(h, 'og:image')).toBe(
      'https://res.cloudinary.com/secondtech/image/upload/c_fill,g_auto,w_1200,h_630/f_jpg,q_auto/v1766/secondtech/annonces/u/b',
    );
    expect(meta(h, 'og:image:width')).toBe('1200');
    expect(meta(h, 'og:image:height')).toBe('630');
    expect(meta(h, 'og:image:type')).toBe('image/jpeg');
    expect(meta(h, 'og:url')).toBe(`https://api.secondtech.sn/partage/annonce/${id}`);
    expect(meta(h, 'og:type')).toBe('product');
    expect(meta(h, 'twitter:card')).toBe('summary_large_image');
    expect(meta(h, 'product:price:currency')).toBe('XOF');
    const fiche = `https://secondtech.sn/annonce/hp-elitebook-840-g6-1-${id}`;
    expect(h).toContain(`<meta http-equiv="refresh" content="0;url=${fiche}" />`);
    expect(h).toContain(`location.replace("${fiche}")`);
    expect(h).not.toMatch(/771112233|Diop/);
  });

  it('annonce vendue : titre « VENDU – … » ; sans photo : carte simple', async () => {
    const h = (await page(await annonce({ statut: 'VENDUE', photo: false })).expect(200)).text;
    expect(meta(h, 'og:title')).toBe('VENDU – HP EliteBook 840 G6 – 185 000 FCFA');
    expect(meta(h, 'og:description')).toMatch(/^Vendu · Très bon état · Dakar — /);
    expect(meta(h, 'og:image')).toBeUndefined();
    expect(meta(h, 'twitter:card')).toBe('summary');
  });

  it('texte du vendeur échappé : aucune balise injectée dans la page', async () => {
    const titre = 'PC "pro" <script>alert(1)</script> & co';
    const h = (
      await page(
        await annonce({ titre, description: `Super </title><img src=x onerror=alert(1)> état ${'x'.repeat(200)}` }),
      ).expect(200)
    ).text;
    expect(h).not.toContain('<script>alert(1)</script>');
    expect(h).not.toContain('<img src=x');
    expect(meta(h, 'og:title')).toBe(
      'PC &quot;pro&quot; &lt;script&gt;alert(1)&lt;/script&gt; &amp; co – 185 000 FCFA',
    );
    expect(meta(h, 'og:description')!.endsWith('…')).toBe(true); // description raccourcie
  });

  it('annonce en attente, inconnue ou adresse invalide : page 404 « Annonce introuvable »', async () => {
    for (const id of [await annonce({ statut: 'EN_ATTENTE' }), '00000000-0000-4000-8000-000000000000', 'pas-un-uuid']) {
      const res = await page(id).expect(404);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.text).toContain('Annonce introuvable');
      expect(res.text).toContain('href="https://secondtech.sn/"');
    }
  });
});

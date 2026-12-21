import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedCategories } from '../src/database/seeds/categories.seed';
import { createTestApp, resetSchema } from './app.factory';

/** Catalogue public (US-10) : GET /annonces, sans compte. Les annonces sont créées directement en base. */
describe('Catalogue public (e2e, US-10)', () => {
  let app: INestApplication;
  let db: DataSource;
  let cat: Record<string, string>;
  const http = () => request(app.getHttpServer());

  const vendeur = async (telephone: string, statut = 'ACTIF') =>
    (
      await db.query(
        `INSERT INTO users (prenom, nom, telephone, password_hash, ville, statut) VALUES ('Awa', 'Diop', $1, 'x', 'Dakar', $2) RETURNING id`,
        [telephone, statut],
      )
    )[0].id as string;

  let n = 0;
  const annonce = async (
    vendeurId: string,
    o: {
      statut?: string;
      titre?: string;
      categorie?: string;
      heuresAvant?: number;
      description?: string;
      etat?: string;
      prix?: number;
      ville?: string;
    } = {},
  ) => {
    n += 1;
    const [{ id }] = await db.query(
      `INSERT INTO annonces (slug, vendeur_id, categorie_id, titre, description, etat, prix, ville, quartier, telephone, statut, publiee_le)
       VALUES ($1, $2, $3, $4, $5, $9::annonce_etat_enum, $6, $10, 'Randoulène', '771234567', $7::annonce_statut_enum,
               CASE WHEN $7::text = 'ACTIVE' THEN now() - make_interval(hours => $8) END)
       RETURNING id`,
      [
        `annonce-${n}`,
        vendeurId,
        cat[o.categorie ?? 'ordinateurs-portables'],
        o.titre ?? `Annonce ${n}`,
        o.description ?? 'Description assez longue pour une annonce de test du catalogue public SecondTech Sn.',
        o.prix ?? 1000 * n,
        o.statut ?? 'ACTIVE',
        o.heuresAvant ?? n,
        o.etat ?? 'BON_ETAT',
        o.ville ?? 'Thiès',
      ],
    );
    await db.query(
      `INSERT INTO photos (annonce_id, url, public_id, position, principale) VALUES
         ($1, $2, $3, 0, false), ($1, $4, $5, 1, true)`,
      [
        id,
        `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/secondtech/annonces/x/${n}a`,
        `secondtech/annonces/x/${n}a`,
        `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/secondtech/annonces/x/${n}b`,
        `secondtech/annonces/x/${n}b`,
      ],
    );
    return id as string;
  };

  beforeAll(async () => {
    await resetSchema();
    ({ app, db } = await createTestApp());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await db.query('TRUNCATE users, categories CASCADE');
    await seedCategories(db);
    cat = Object.fromEntries(
      (await db.query(`SELECT slug, id FROM categories`)).map((c: { slug: string; id: string }) => [c.slug, c.id]),
    );
    n = 0;
  });

  it('25 annonces dont 5 en attente → seules les 20 actives, plus récentes d’abord, sur 2 pages de 12', async () => {
    const v = await vendeur('771234567');
    for (let i = 0; i < 25; i++) await annonce(v, { statut: i % 5 === 0 ? 'EN_ATTENTE' : 'ACTIVE' });

    const p1 = await http().get('/annonces?limit=12').expect(200);
    expect(p1.body).toMatchObject({ page: 1, limit: 12, total: 20, hasMore: true });
    expect(p1.body.items).toHaveLength(12);
    const p2 = await http().get('/annonces?limit=12&page=2').expect(200);
    expect(p2.body).toMatchObject({ page: 2, total: 20, hasMore: false });
    expect(p2.body.items).toHaveLength(8);

    const all = [...p1.body.items, ...p2.body.items];
    expect(new Set(all.map((a) => a.id)).size).toBe(20);
    const dates = all.map((a) => new Date(a.publieeLe).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    expect(all[0].titre).toBe('Annonce 2'); // publiée il y a 2 h, la plus récente des actives

    const defaut = await http().get('/annonces').expect(200);
    expect(defaut.body).toMatchObject({ limit: 20, total: 20, hasMore: false });
  });

  it('carte légère : vignette 4:3 de la photo principale, jamais le téléphone ; mise en cache courte', async () => {
    const v = await vendeur('771234567');
    await annonce(v, { titre: 'HP EliteBook 840 G6' });
    const res = await http().get('/annonces').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=300');
    const [card] = res.body.items;
    expect(Object.keys(card).sort()).toEqual(['etat', 'id', 'prix', 'publieeLe', 'slug', 'thumb', 'titre', 'ville']);
    expect(card).toMatchObject({ titre: 'HP EliteBook 840 G6', prix: 1000, etat: 'BON_ETAT', ville: 'Thiès' });
    expect(card.thumb).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_fill,g_auto,ar_4:3,w_480/f_auto,q_auto/v1/secondtech/annonces/x/1b',
    );
    expect(JSON.stringify(res.body)).not.toContain('771234567');
  });

  it('un vendeur suspendu : ses annonces disparaissent du catalogue', async () => {
    const actif = await vendeur('771234567');
    const suspendu = await vendeur('781234567');
    await annonce(actif);
    await annonce(suspendu);
    await annonce(suspendu);
    expect((await http().get('/annonces').expect(200)).body.total).toBe(3);
    await db.query(`UPDATE users SET statut = 'SUSPENDU' WHERE id = $1`, [suspendu]);
    const res = await http().get('/annonces').expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items.map((a: { titre: string }) => a.titre)).toEqual(['Annonce 1']);
  });

  it('ni vendues, ni rejetées, ni archivées', async () => {
    const v = await vendeur('771234567');
    await annonce(v);
    await annonce(v, { statut: 'VENDUE' });
    await annonce(v, { statut: 'ARCHIVEE' });
    await db.query(`UPDATE annonces SET statut = 'REJETEE', motif_rejet = 'Photos floues' WHERE titre = 'Annonce 2'`);
    expect((await http().get('/annonces').expect(200)).body.total).toBe(1);
  });

  it('catégorie (ligne défilante) et mot-clé sans majuscules ni accents', async () => {
    const v = await vendeur('771234567');
    await annonce(v, { titre: 'iPhone 12 128 Go', categorie: 'telephones-et-tablettes' });
    await annonce(v, {
      titre: 'Imprimante Epson',
      categorie: 'imprimantes-et-peripheriques',
      description: 'Téléphone fourni ? Non. ' + 'x'.repeat(80),
    });
    await annonce(v, { titre: 'HP EliteBook' });
    const tel = await http().get('/annonces?categorie=telephones-et-tablettes').expect(200);
    expect(tel.body.items.map((a: { titre: string }) => a.titre)).toEqual(['iPhone 12 128 Go']);
    const q = await http()
      .get(`/annonces?q=${encodeURIComponent('TELEPHONE')}`)
      .expect(200);
    expect(q.body.items.map((a: { titre: string }) => a.titre)).toEqual(['Imprimante Epson']);
    expect((await http().get('/annonces?q=iphone').expect(200)).body.total).toBe(1);
    expect((await http().get('/annonces?q=100%25').expect(200)).body.total).toBe(0); // « % » n'est pas un joker
    expect((await http().get('/annonces?categorie=inconnue').expect(200)).body.total).toBe(0);
  });

  it('paramètres invalides → 400 en français', async () => {
    expect((await http().get('/annonces?limit=49').expect(400)).body.errors.limit).toBe('48 annonces maximum par page');
    expect((await http().get('/annonces?page=0').expect(400)).body.errors.page).toBe('Page invalide');
    expect((await http().get('/annonces?categorie=Pas%20Un%20Slug').expect(400)).body.errors.categorie).toBe(
      'Catégorie invalide',
    );
    expect((await http().get('/annonces?statut=EN_ATTENTE').expect(400)).body.errors.statut).toBe('Champ non autorisé');
  });

  describe('US-11 · filtres combinables', () => {
    beforeEach(async () => {
      const v = await vendeur('771234567');
      const tel = 'telephones-et-tablettes';
      // La seule qui respecte les 4 conditions :
      await annonce(v, { titre: 'OK iPhone 12', categorie: tel, etat: 'BON_ETAT', prix: 120000, ville: 'Dakar' });
      await annonce(v, {
        titre: 'OK Galaxy limite basse',
        categorie: tel,
        etat: 'POUR_PIECES',
        prix: 50000,
        ville: 'Dakar',
      });
      await annonce(v, {
        titre: 'OK Tecno limite haute',
        categorie: tel,
        etat: 'TRES_BON_ETAT',
        prix: 150000,
        ville: 'Dakar',
      });
      // Une condition ratée chacune :
      await annonce(v, { titre: 'Neuf', categorie: tel, etat: 'NEUF', prix: 120000, ville: 'Dakar' });
      await annonce(v, { titre: 'Trop cher', categorie: tel, etat: 'BON_ETAT', prix: 150001, ville: 'Dakar' });
      await annonce(v, { titre: 'Pas assez cher', categorie: tel, etat: 'BON_ETAT', prix: 49999, ville: 'Dakar' });
      await annonce(v, { titre: 'À Thiès', categorie: tel, etat: 'BON_ETAT', prix: 120000, ville: 'Thiès' });
      await annonce(v, {
        titre: 'Ordinateur',
        categorie: 'ordinateurs-portables',
        etat: 'BON_ETAT',
        prix: 120000,
        ville: 'Dakar',
      });
      await annonce(v, {
        titre: 'En attente',
        categorie: tel,
        etat: 'BON_ETAT',
        prix: 120000,
        ville: 'Dakar',
        statut: 'EN_ATTENTE',
      });
    });
    const titres = async (qs: string) => {
      const res = await http().get(`/annonces?${qs}`).expect(200);
      return { total: res.body.total, titres: res.body.items.map((a: { titre: string }) => a.titre).sort() };
    };

    it('Téléphones + Occasion + 50 000–150 000 + Dakar → seules celles qui respectent les 4 conditions', async () => {
      expect(
        await titres('categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&prixMax=150000&ville=Dakar'),
      ).toEqual({ total: 3, titres: ['OK Galaxy limite basse', 'OK Tecno limite haute', 'OK iPhone 12'] });
    });

    it('chaque filtre seul, et avec le mot-clé', async () => {
      expect((await titres('etat=neuf')).titres).toEqual(['Neuf']);
      expect((await titres('etat=OCCASION')).total).toBe(7);
      expect((await titres('prixMin=150000')).titres).toEqual(['OK Tecno limite haute', 'Trop cher']);
      expect((await titres('prixMax=50000')).titres).toEqual(['OK Galaxy limite basse', 'Pas assez cher']);
      expect((await titres(`ville=${encodeURIComponent('Thiès')}`)).titres).toEqual(['À Thiès']);
      expect((await titres('ville=Dakar&q=iphone')).titres).toEqual(['OK iPhone 12']);
      expect((await titres('')).total).toBe(8);
    });

    it('filtres invalides → 400 en français', async () => {
      const err = async (qs: string) => (await http().get(`/annonces?${qs}`).expect(400)).body.errors;
      expect(await err('etat=reconditionne')).toEqual({ etat: 'État : neuf ou occasion' });
      expect(await err('prixMin=-1')).toEqual({ prixMin: 'Prix minimum invalide' });
      expect(await err('prixMax=abc')).toEqual({ prixMax: 'Prix maximum invalide' });
      expect(await err('prixMin=150000&prixMax=50000')).toEqual({
        prixMax: 'Le prix maximum doit être supérieur ou égal au prix minimum',
      });
      expect(await err('ville=Paris')).toEqual({ ville: 'Choisissez une ville dans la liste' });
    });
  });

  describe('US-12 · recherche par mot-clé', () => {
    beforeEach(async () => {
      const v = await vendeur('771234567');
      const tel = 'telephones-et-tablettes';
      await annonce(v, { titre: 'iPhone 12 128 Go bleu', categorie: tel, heuresAvant: 5 });
      await annonce(v, { titre: 'iPhone 11 64 Go', categorie: tel, heuresAvant: 1 });
      await annonce(v, { titre: 'HP EliteBook 840 G6', ville: 'Dakar' });
      await annonce(v, { titre: 'Tecno Camon 20 Pro', categorie: tel });
      await annonce(v, { titre: 'Xiaomi Redmi Note 12', categorie: tel });
      await annonce(v, {
        titre: 'Imprimante Epson EcoTank',
        categorie: 'imprimantes-et-peripheriques',
        description: 'Imprimante neuve, livrée avec câble. Elle peut imprimer depuis un téléphone en Wi-Fi.',
      });
      await annonce(v, { titre: 'MacBook Air M1', ville: 'Dakar' });
      await annonce(v, { titre: 'Samsung Galaxy A54', categorie: tel, statut: 'EN_ATTENTE' });
    });
    const titres = async (q: string, extra = '') =>
      (
        await http()
          .get(`/annonces?q=${encodeURIComponent(q)}${extra}`)
          .expect(200)
      ).body.items.map((a: { titre: string }) => a.titre);

    it('jeu d’essai de la carte', async () => {
      // « iphon », « Iphone » : les deux iPhone ; « IPHONE 12 » : seulement l'iPhone 12
      expect((await titres('iphon')).sort()).toEqual(['iPhone 11 64 Go', 'iPhone 12 128 Go bleu']);
      expect((await titres('Iphone')).sort()).toEqual(['iPhone 11 64 Go', 'iPhone 12 128 Go bleu']);
      expect(await titres('IPHONE 12')).toEqual(['iPhone 12 128 Go bleu']);
      // sans accent → trouve « téléphone » dans la description (et pas les iPhone par ressemblance)
      expect(await titres('telephone')).toEqual(['Imprimante Epson EcoTank']);
      expect(await titres('TÉLÉPHONE')).toEqual(['Imprimante Epson EcoTank']);
      expect(await titres('macbook m3 ziguinchor')).toEqual([]);
    });

    it('fautes simples tolérées dans le titre, sans bruit sur les mots courts', async () => {
      expect(await titres('elitbook')).toEqual(['HP EliteBook 840 G6']);
      expect(await titres('elitebok')).toEqual(['HP EliteBook 840 G6']);
      expect(await titres('techno')).toEqual(['Tecno Camon 20 Pro']);
      expect(await titres('xiomi')).toEqual(['Xiaomi Redmi Note 12']);
      expect(await titres('imprimente epson')).toEqual(['Imprimante Epson EcoTank']);
      expect(await titres('macbok')).toEqual(['MacBook Air M1']);
      expect(await titres('m3')).toEqual([]); // trop court : cherché tel quel seulement
      expect(await titres('samsung')).toEqual([]); // l'annonce Samsung est en attente
    });

    it('les annonces où le mot est trouvé tel quel passent avant celles trouvées malgré une faute', async () => {
      // « iphone 12 » : l'iPhone 12 (2 mots exacts) avant l'iPhone 11, pourtant plus récent
      const v = (await db.query(`SELECT id FROM users LIMIT 1`))[0].id;
      await annonce(v, { titre: 'Coque iPhon 12 (faute du vendeur)', heuresAvant: 0 });
      const res = await titres('iphone 12');
      expect(res[0]).toBe('iPhone 12 128 Go bleu');
      expect(res).toContain('Coque iPhon 12 (faute du vendeur)');
    });

    it('se combine avec les filtres (US-11)', async () => {
      expect(await titres('macbook', '&ville=Dakar')).toEqual(['MacBook Air M1']);
      expect(await titres('macbook', `&ville=${encodeURIComponent('Thiès')}`)).toEqual([]);
      expect((await titres('iphone', '&categorie=telephones-et-tablettes')).length).toBe(2);
      const res = await http().get('/annonces?q=iphon&limit=1').expect(200);
      expect(res.body).toMatchObject({ total: 2, hasMore: true });
    });
  });

  describe('US-13 · tri', () => {
    beforeEach(async () => {
      const v = await vendeur('771234567');
      // 23 annonces avec beaucoup d'égalités : 4 prix seulement, et des dates identiques.
      for (let i = 0; i < 23; i++)
        await annonce(v, {
          titre: `Annonce ${i}`,
          prix: [50000, 10000, 50000, 90000][i % 4],
          heuresAvant: Math.floor(i / 3),
        });
      await annonce(v, { titre: 'En attente', prix: 1, statut: 'EN_ATTENTE' });
      // Dates exactement égales par groupes de 3 : seul l'identifiant peut départager.
      await db.query(`UPDATE annonces SET publiee_le = date_trunc('hour', publiee_le) WHERE publiee_le IS NOT NULL`);
    });
    type Card = { id: string; titre: string; prix: number; publieeLe: string };
    const toutesLesPages = async (qs: string) => {
      const out: Card[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await http().get(`/annonces?limit=5&page=${page}${qs}`).expect(200);
        out.push(...res.body.items);
        if (!res.body.hasMore) break;
      }
      return out;
    };
    const date = (c: Card) => new Date(c.publieeLe).getTime();

    it.each([
      ['', (a: Card, b: Card) => date(b) - date(a)],
      ['&sort=recent', (a: Card, b: Card) => date(b) - date(a)],
      ['&sort=prix_asc', (a: Card, b: Card) => a.prix - b.prix || date(b) - date(a)],
      ['&sort=prix_desc', (a: Card, b: Card) => b.prix - a.prix || date(b) - date(a)],
    ])('%s : bon ordre sur toutes les pages, aucune annonce en double ni oubliée', async (qs, cmp) => {
      const all = await toutesLesPages(qs);
      expect(all).toHaveLength(23);
      expect(new Set(all.map((a) => a.id)).size).toBe(23);
      for (let i = 1; i < all.length; i++) expect(cmp(all[i - 1], all[i])).toBeLessThanOrEqual(0);
      // ordre identique d'une requête à l'autre (départage stable)
      expect((await toutesLesPages(qs)).map((a) => a.id)).toEqual(all.map((a) => a.id));
    });

    it('prix croissant : moins chères d’abord, la plus récente à prix égal ; se combine avec filtres et mot-clé', async () => {
      const all = await toutesLesPages('&sort=prix_asc');
      expect(all.slice(0, 6).map((a) => a.prix)).toEqual([10000, 10000, 10000, 10000, 10000, 10000]);
      expect(all[0].titre).toBe('Annonce 1'); // la plus récente des annonces à 10 000
      expect(
        await db.query(`SELECT count(DISTINCT publiee_le)::int AS n FROM annonces WHERE statut = 'ACTIVE'`),
      ).toEqual([{ n: 8 }]);
      expect(all.at(-1)!.prix).toBe(90000);
      const filtre = await toutesLesPages('&sort=prix_desc&prixMax=50000&q=annonce');
      expect(filtre).toHaveLength(18);
      expect(filtre[0].prix).toBe(50000);
      expect(filtre.at(-1)!.prix).toBe(10000);
    });

    it('tri inconnu → 400 en français', async () => {
      expect((await http().get('/annonces?sort=prix').expect(400)).body.errors).toEqual({
        sort: 'Tri : recent, prix_asc ou prix_desc',
      });
    });
  });
});

import { saveSession } from './session';
import { fakeSession, respond } from '../test-utils';
import { EMPTY_FORM } from './annonce';
import { clearDraft, loadDraft, saveDraft } from './draft';
import { PUBLISH_MESSAGES, PublishError, publishDraft } from './publish';

const form = {
  ...EMPTY_FORM,
  titre: ' HP EliteBook 840 G6 ',
  categorieId: 'c1',
  etat: 'BON_ETAT' as const,
  description: 'x'.repeat(90),
  prix: '185000',
  negociable: true,
  ville: 'Dakar',
  quartier: 'Plateau',
  telephone: '77 123 45 67',
  anneeAchat: '2022',
};
const photo = (id: string) => ({
  id,
  name: `${id}.jpg`,
  type: 'image/jpeg',
  size: 3,
  blob: new Blob(['abc'], { type: 'image/jpeg' }),
});

type Call = { url: string; method: string; body: unknown };
let calls: Call[];

function mockApi(handler: (c: Call, n: number) => Response | Promise<Response>) {
  let n = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const c = { url: String(url), method: init?.method ?? 'GET', body: init?.body };
    calls.push(c);
    return handler(c, n++);
  });
}

const LOCAL_TICKET = {
  provider: 'local',
  uploadUrl: 'http://api/uploads/photos',
  fileField: 'photo',
  fields: {},
  maxBytes: 5,
};
const okUpload = (c: Call, i: number) =>
  c.url.endsWith('/uploads/signature')
    ? respond(200, LOCAL_TICKET)
    : c.url.endsWith('/uploads/photos')
      ? respond(201, { publicId: `annonces/u1/p${i}.jpg`, url: `http://api/uploads/p${i}.jpg` })
      : respond(201, { id: 'a1', slug: 'hp', titre: 'HP', statut: 'EN_ATTENTE' });

beforeEach(async () => {
  calls = [];
  localStorage.clear();
  saveSession(fakeSession());
  await clearDraft();
  await saveDraft({ form, photos: [photo('a'), photo('b'), photo('c')], etape: 2, aPublier: true });
});
afterEach(() => vi.restoreAllMocks());

describe('publishDraft', () => {
  it('envoie les photos une par une, crée l’annonce puis vide le brouillon', async () => {
    mockApi(okUpload);
    const progress: string[] = [];
    const res = await publishDraft((p) => progress.push(p.etape === 'photos' ? `${p.numero}/${p.total}` : 'annonce'));
    expect(res).toMatchObject({ id: 'a1', statut: 'EN_ATTENTE' });
    expect(progress).toEqual(['1/3', '2/3', '3/3', 'annonce']);
    expect(calls.map((c) => `${c.method} ${c.url.replace(/^.*?(\/[a-z/]+)$/, '$1')}`)).toEqual([
      'POST /uploads/signature',
      'POST /uploads/photos',
      'POST /uploads/photos',
      'POST /uploads/photos',
      'POST /annonces',
    ]);
    expect(calls[1].body).toBeInstanceOf(FormData);
    const body = JSON.parse(calls[4].body as string);
    expect(body).toMatchObject({
      titre: 'HP EliteBook 840 G6',
      prix: 185000,
      anneeAchat: 2022,
      telephone: '771234567',
      negociable: true,
      photos: [
        { publicId: 'annonces/u1/p1.jpg', principale: true },
        { publicId: 'annonces/u1/p2.jpg', principale: false },
        { publicId: 'annonces/u1/p3.jpg', principale: false },
      ],
    });
    expect(body.whatsapp).toBeUndefined();
    expect(body.clientRef).toMatch(/^[0-9a-f-]{36}$/);
    expect(await loadDraft()).toBeNull();
  });

  it('envoie la photo principale choisie (US-08), pas forcément la première', async () => {
    await saveDraft({
      form,
      photos: [photo('a'), photo('b'), { ...photo('c'), principale: true }],
      etape: 2,
      aPublier: true,
    });
    mockApi(okUpload);
    await publishDraft();
    const body = JSON.parse(calls.at(-1)!.body as string);
    expect(body.photos.map((p: { principale: boolean }) => p.principale)).toEqual([false, false, true]);
  });

  it('réseau coupé : rien n’est perdu, le nouvel essai reprend sans renvoyer les photos reçues', async () => {
    mockApi((c, n) => (n === 2 ? Promise.reject(new TypeError('Failed to fetch')) : okUpload(c, n)));
    const err = await publishDraft().catch((e) => e);
    expect(err).toBeInstanceOf(PublishError);
    expect(err).toMatchObject({ retryable: true, message: PUBLISH_MESSAGES.network });
    const kept = await loadDraft();
    expect(kept?.photos.map((p) => Boolean(p.uploaded))).toEqual([true, false, false]);
    const ref = kept?.clientRef;

    calls = [];
    vi.restoreAllMocks();
    mockApi((c, n) => okUpload(c, n + 1));
    await publishDraft();
    expect(calls.filter((c) => c.url.endsWith('/uploads/photos'))).toHaveLength(2);
    expect(JSON.parse(calls.at(-1)!.body as string).clientRef).toBe(ref);
  });

  it('annonce refusée par l’API : il faut la corriger (pas de « Réessayer »)', async () => {
    mockApi((c, n) =>
      c.url.endsWith('/annonces')
        ? respond(400, {
            message: 'Certains champs sont invalides',
            errors: { prix: 'Le prix doit être d’au moins 100 FCFA' },
          })
        : okUpload(c, n),
    );
    const err = await publishDraft().catch((e) => e);
    expect(err).toMatchObject({ retryable: false });
    expect(err.message).toContain('Le prix doit être d’au moins 100 FCFA');
    expect(await loadDraft()).not.toBeNull();
  });

  it('photo introuvable côté serveur : les photos seront toutes renvoyées', async () => {
    mockApi((c, n) =>
      c.url.endsWith('/annonces')
        ? respond(400, { errors: { photos: 'Une photo n’a pas été reçue par le serveur : renvoyez-la.' } })
        : okUpload(c, n),
    );
    const err = await publishDraft().catch((e) => e);
    expect(err).toMatchObject({ retryable: true });
    expect((await loadDraft())?.photos.every((p) => !p.uploaded)).toBe(true);
  });

  it('erreur serveur : on peut réessayer', async () => {
    mockApi(() => respond(500, { message: 'boom' }));
    await expect(publishDraft()).rejects.toMatchObject({ retryable: true, message: PUBLISH_MESSAGES.generic });
  });

  it('sans brouillon : rien à publier', async () => {
    await clearDraft();
    await expect(publishDraft()).rejects.toMatchObject({ retryable: false, message: PUBLISH_MESSAGES.noDraft });
  });
});

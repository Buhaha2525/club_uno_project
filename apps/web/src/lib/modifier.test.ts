import { respond } from '../test-utils';
import { AnnonceDetail, corpsModification, enregistrerModifications, versFormulaire } from './modifier';
import { PublishError } from './publish';

const DETAIL: AnnonceDetail = {
  id: 'a1',
  slug: 'hp-a1',
  titre: 'HP EliteBook 840 G6',
  categorie: { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
  etat: 'BON_ETAT',
  description: 'Très bon PC portable, batterie neuve, chargeur d’origine fourni, aucune rayure sur l’écran.',
  prix: 185000,
  negociable: true,
  ville: 'Dakar',
  quartier: 'Médina',
  telephone: '771234567',
  whatsapp: null,
  marque: 'HP',
  anneeAchat: 2021,
  couleur: null,
  reference: null,
  statut: 'REJETEE',
  motifRejet: 'Photos floues',
  photos: [
    { publicId: 'p/2', url: 'http://x/2.jpg', thumb: 'http://x/t2.jpg', position: 1, principale: false },
    { publicId: 'p/1', url: 'http://x/1.jpg', thumb: 'http://x/t1.jpg', position: 0, principale: true },
  ],
};

afterEach(() => vi.restoreAllMocks());

describe('modification d’une annonce (US-17)', () => {
  it('pré-remplit le formulaire et garde les photos en ligne dans l’ordre', () => {
    const { form, photos } = versFormulaire(DETAIL);
    expect(form).toMatchObject({ titre: 'HP EliteBook 840 G6', categorieId: 'c1', prix: '185000', anneeAchat: '2021' });
    expect(form.telephone).toBe('77 123 45 67');
    expect(form.whatsapp).toBe('');
    expect(photos.map((p) => p.uploaded?.publicId)).toEqual(['p/1', 'p/2']);
    expect(photos[0]).toMatchObject({ principale: true, preview: 'http://x/t1.jpg' });
  });

  it('corps du PATCH : champs facultatifs vidés → null, pas de clientRef, photos par identifiant', () => {
    const { form, photos } = versFormulaire(DETAIL);
    const body = corpsModification({ ...form, marque: '', anneeAchat: '' }, photos);
    expect(body).toMatchObject({
      marque: null,
      anneeAchat: null,
      whatsapp: null,
      prix: 185000,
      telephone: '771234567',
    });
    expect(body).not.toHaveProperty('clientRef');
    expect(body.photos).toEqual([
      { publicId: 'p/1', principale: true },
      { publicId: 'p/2', principale: false },
    ]);
  });

  it('n’envoie que les nouvelles photos, puis PATCH', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push(`${init?.method} ${String(url).replace('http://localhost:3000', '')}`);
      if (String(url).endsWith('/uploads/signature'))
        return respond(200, {
          provider: 'local',
          uploadUrl: '/uploads/photos',
          fileField: 'file',
          fields: {},
          maxBytes: 1,
        });
      if (String(url).endsWith('/uploads/photos')) return respond(201, { publicId: 'p/3', url: 'http://x/3.jpg' });
      return respond(200, DETAIL);
    });
    const { form, photos } = versFormulaire(DETAIL);
    const nouvelle = { id: 'n', name: 'n.jpg', type: 'image/jpeg', size: 3, blob: new Blob(['abc']) };
    const etapes: string[] = [];
    await enregistrerModifications('a1', form, [...photos, nouvelle], (p) => etapes.push(p.etape));
    expect(calls).toEqual(['POST /uploads/signature', 'POST /uploads/photos', 'PATCH /annonces/a1']);
    expect(etapes.at(-1)).toBe('annonce');
  });

  it('sans nouvelle photo : pas de demande d’envoi ; vendue → message clair', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(respond(409, { message: 'vendue', code: 'ANNONCE_VENDUE' }));
    const { form, photos } = versFormulaire(DETAIL);
    const err = await enregistrerModifications('a1', form, photos).catch((e) => e);
    expect(err).toBeInstanceOf(PublishError);
    expect(err.message).toMatch(/vendue : elle ne peut plus être modifiée/);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockResolvedValue(respond(404, { message: 'x' }));
    expect((await enregistrerModifications('a1', form, photos).catch((e) => e)).message).toBe('Annonce introuvable.');
  });
});

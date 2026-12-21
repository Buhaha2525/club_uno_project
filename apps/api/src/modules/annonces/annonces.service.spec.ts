import { BadRequestException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AnnonceStatut, EtatProduit } from '../../common/enums';
import { AnnoncesController } from './annonces.controller';

const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;
import { AnnoncesService, PHOTO_NOT_RECEIVED } from './annonces.service';
import { CreateAnnonceDto } from './dto/create-annonce.dto';

const V = '11111111-1111-4111-8111-111111111111';
const pid = (n: number) => `annonces/${V}/0000000${n}-0000-4000-8000-000000000000.jpg`;

const dto = (over: Partial<CreateAnnonceDto> = {}): CreateAnnonceDto => ({
  titre: 'HP EliteBook 840 G6',
  categorieId: 'c1',
  etat: EtatProduit.BON_ETAT,
  description: 'x'.repeat(80),
  prix: 185000,
  ville: 'Dakar',
  quartier: 'Plateau',
  telephone: '77 123 45 67',
  whatsapp: '+221 78 123 45 67',
  photos: [{ publicId: pid(1) }, { publicId: pid(2), principale: true }],
  ...over,
});

function setup() {
  const saved: Record<string, unknown>[] = [];
  const inserted: Record<string, unknown>[][] = [];
  const annonceRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => {
      saved.push(x);
      return { ...x, id: 'a1' };
    }),
  };
  const photoRepo = { insert: jest.fn(async (rows) => inserted.push(rows)) };
  const manager = { getRepository: (e: { name: string }) => (e.name === 'Annonce' ? annonceRepo : photoRepo) };
  const db = {
    transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => fn(manager)),
    getRepository: () => annonceRepo,
    query: jest.fn(),
  };
  const categories = { findActiveById: jest.fn().mockResolvedValue({ id: 'c1' }) };
  const storage = {
    verify: jest.fn(async (u: string, p: { publicId: string }) =>
      p.publicId.startsWith(`annonces/${u}/`) ? `http://x/uploads/${p.publicId}` : null,
    ),
  };
  const service = new AnnoncesService(db as never, categories as never, storage as never);
  return { service, db, annonceRepo, categories, storage, saved, inserted };
}

const errorsOf = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: BadRequestException) => (e.getResponse() as { errors: Record<string, string> }).errors,
  );

describe('AnnoncesService.create', () => {
  it('crée l’annonce en attente, normalise les numéros et range les photos', async () => {
    const { service, saved, inserted } = setup();
    const res = await service.create(V, dto());
    expect(res).toMatchObject({ id: 'a1', statut: AnnonceStatut.EN_ATTENTE, nouvelle: true });
    expect(saved[0]).toMatchObject({
      telephone: '771234567',
      whatsapp: '781234567',
      negociable: false,
      marque: null,
      clientRef: null,
    });
    expect(String(saved[0].slug)).toMatch(/^hp-elitebook-840-g6-[0-9a-f]{6}$/);
    expect(inserted[0]).toEqual([
      { annonceId: 'a1', publicId: pid(1), url: `http://x/uploads/${pid(1)}`, position: 0, principale: false },
      { annonceId: 'a1', publicId: pid(2), url: `http://x/uploads/${pid(2)}`, position: 1, principale: true },
    ]);
  });

  it('renvoie l’annonce existante pour une référence déjà utilisée', async () => {
    const { service, annonceRepo, db } = setup();
    annonceRepo.findOne.mockResolvedValue({ id: 'a0', slug: 's', titre: 't', statut: AnnonceStatut.EN_ATTENTE });
    await expect(service.create(V, dto({ clientRef: 'r1' }))).resolves.toMatchObject({ id: 'a0', nouvelle: false });
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('gère deux envois simultanés avec la même référence', async () => {
    const { service, annonceRepo, db } = setup();
    db.transaction.mockRejectedValue(
      new QueryFailedError('INSERT', [], new Error('duplicate key uq_annonces_client_ref')),
    );
    annonceRepo.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'a0', slug: 's', titre: 't', statut: AnnonceStatut.EN_ATTENTE });
    await expect(service.create(V, dto({ clientRef: 'r1' }))).resolves.toMatchObject({ id: 'a0', nouvelle: false });
  });

  it('relance les autres erreurs de base', async () => {
    const { service, db } = setup();
    db.transaction.mockRejectedValue(new Error('boom'));
    await expect(service.create(V, dto())).rejects.toThrow('boom');
  });

  it('refuse une catégorie inactive', async () => {
    const { service, categories } = setup();
    categories.findActiveById.mockResolvedValue(null);
    expect(await errorsOf(service.create(V, dto()))).toEqual({ categorieId: 'Choisissez une catégorie dans la liste' });
  });

  it('refuse une photo en double, d’un autre vendeur ou absente', async () => {
    const { service, storage } = setup();
    expect(await errorsOf(service.create(V, dto({ photos: [{ publicId: pid(1) }, { publicId: pid(1) }] })))).toEqual({
      photos: 'La même photo est envoyée deux fois',
    });
    const autre = pid(1).replace(V, '22222222-2222-4222-8222-222222222222');
    expect(await errorsOf(service.create(V, dto({ photos: [{ publicId: autre }] })))).toEqual({
      photos: PHOTO_NOT_RECEIVED,
    });
    expect(
      await errorsOf(
        service.create(
          V,
          dto({
            photos: [
              { publicId: pid(1), principale: true },
              { publicId: pid(2), principale: true },
            ],
          }),
        ),
      ),
    ).toEqual({ photos: 'Une seule photo principale par annonce' });
    storage.verify.mockResolvedValue(null);
    expect(await errorsOf(service.create(V, dto()))).toEqual({ photos: PHOTO_NOT_RECEIVED });
  });
});

describe('AnnoncesService.listMine / controller', () => {
  it('convertit le nombre de photos et passe par le contrôleur', async () => {
    const { service, db } = setup();
    db.query.mockResolvedValue([{ id: 'a1', nbPhotos: '3' }]);
    const c = new AnnoncesController(service, CONFIG, {} as never);
    await expect(c.mine({ id: V } as never)).resolves.toEqual([{ id: 'a1', thumb: null, nbPhotos: 3 }]);
    expect(db.query.mock.calls[0][1]).toEqual([V]);
    await expect(c.create({ id: V } as never, dto())).resolves.toMatchObject({ nouvelle: true });
  });
});

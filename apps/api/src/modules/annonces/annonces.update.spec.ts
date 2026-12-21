import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AnnonceStatut, EtatProduit } from '../../common/enums';
import { AnnoncesController } from './annonces.controller';

const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;
import { ANNONCE_MESSAGES, AnnoncesService } from './annonces.service';

const V = '11111111-1111-4111-8111-111111111111';
const AUTRE = '22222222-2222-4222-8222-222222222222';

function setup(statut = AnnonceStatut.ACTIVE) {
  const annonce = {
    id: 'a1',
    slug: 'hp-elitebook-840-g6-3f9a2c',
    vendeurId: V,
    titre: 'HP EliteBook 840 G6',
    categorieId: 'c1',
    categorie: { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
    etat: EtatProduit.BON_ETAT,
    description: 'x'.repeat(80),
    prix: 185000,
    negociable: true,
    ville: 'Dakar',
    quartier: 'Plateau',
    telephone: '771234567',
    whatsapp: '781234567',
    marque: 'HP',
    anneeAchat: 2022,
    couleur: null,
    reference: null,
    statut,
    motifRejet: statut === AnnonceStatut.REJETEE ? 'Photos floues' : null,
    vues: 3,
    publieeLe: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const photos = [
    { annonceId: 'a1', publicId: `annonces/${V}/p1.jpg`, url: 'http://x/p1.jpg', position: 0, principale: true },
  ];
  const annonceRepo = {
    findOne: jest.fn(async () => ({ ...annonce })),
    update: jest.fn(async (_w: unknown, set: object) => Object.assign(annonce, set)),
  };
  const photoRepo = {
    find: jest.fn(async () => photos),
    delete: jest.fn(async () => photos.splice(0)),
    insert: jest.fn(async (rows: typeof photos) => photos.push(...rows)),
  };
  const repo = (e: { name: string }) => (e.name === 'Annonce' ? annonceRepo : photoRepo);
  const db = {
    transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn({ getRepository: repo })),
    getRepository: repo,
  };
  const categories = { findActiveById: jest.fn(async (id: string) => (id === 'c1' || id === 'c2' ? { id } : null)) };
  const storage = {
    verify: jest.fn(async (u: string, p: { publicId: string }) =>
      p.publicId.startsWith(`annonces/${u}/`) ? `http://x/${p.publicId}` : null,
    ),
  };
  const service = new AnnoncesService(db as never, categories as never, storage as never);
  return { service, annonce, annonceRepo, photoRepo, photos, storage };
}

describe('AnnoncesService.getMine', () => {
  it('donne le détail complet au propriétaire, avec photos et vignettes', async () => {
    const { service } = setup();
    const d = await service.getMine(V, 'a1');
    expect(d).toMatchObject({ id: 'a1', telephone: '771234567', categorie: { slug: 'ordinateurs-portables' } });
    expect(d.photos).toEqual([
      {
        publicId: `annonces/${V}/p1.jpg`,
        url: 'http://x/p1.jpg',
        thumb: 'http://x/p1.jpg',
        position: 0,
        principale: true,
      },
    ]);
  });

  it('403 pour un autre vendeur, 404 si l’annonce n’existe pas', async () => {
    const { service, annonceRepo } = setup();
    await expect(service.getMine(AUTRE, 'a1')).rejects.toBeInstanceOf(ForbiddenException);
    annonceRepo.findOne.mockResolvedValueOnce(null as never);
    await expect(service.getMine(V, 'a1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AnnoncesService.update', () => {
  it('applique seulement les champs envoyés et renvoie l’annonce en modération', async () => {
    const { service, annonceRepo } = setup(AnnonceStatut.REJETEE);
    const d = await service.update(V, 'a1', {
      titre: 'HP EliteBook 850 G7',
      categorieId: 'c2',
      etat: EtatProduit.NEUF,
      description: 'y'.repeat(90),
      prix: 170000,
      negociable: false,
      ville: 'Thiès',
      quartier: 'Randoulène',
      telephone: '+221 77 000 11 22',
      whatsapp: null,
      marque: 'Hewlett-Packard',
      anneeAchat: 2023,
      couleur: 'Gris',
      reference: '5CG1234',
    });
    expect(annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      {
        statut: AnnonceStatut.EN_ATTENTE,
        motifRejet: null,
        titre: 'HP EliteBook 850 G7',
        slug: 'hp-elitebook-850-g7-3f9a2c',
        categorieId: 'c2',
        etat: EtatProduit.NEUF,
        description: 'y'.repeat(90),
        prix: 170000,
        negociable: false,
        ville: 'Thiès',
        quartier: 'Randoulène',
        telephone: '770001122',
        whatsapp: null,
        marque: 'Hewlett-Packard',
        anneeAchat: 2023,
        couleur: 'Gris',
        reference: '5CG1234',
      },
    );
    expect(d.statut).toBe(AnnonceStatut.EN_ATTENTE);
  });

  it('normalise un nouveau WhatsApp ; un seul champ suffit', async () => {
    const { service, annonceRepo } = setup();
    await service.update(V, 'a1', { whatsapp: '78 765 43 21' });
    expect(annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { statut: AnnonceStatut.EN_ATTENTE, motifRejet: null, whatsapp: '787654321' },
    );
  });

  it('remplace les photos : les actuelles sont gardées sans revérification, les nouvelles sont vérifiées', async () => {
    const { service, photos, storage } = setup();
    await service.update(V, 'a1', {
      photos: [{ publicId: `annonces/${V}/p2.jpg`, principale: true }, { publicId: `annonces/${V}/p1.jpg` }],
    });
    expect(storage.verify).toHaveBeenCalledTimes(1);
    expect(photos.map((p) => [p.publicId, p.url, p.position, p.principale])).toEqual([
      [`annonces/${V}/p2.jpg`, `http://x/annonces/${V}/p2.jpg`, 0, true],
      [`annonces/${V}/p1.jpg`, 'http://x/p1.jpg', 1, false],
    ]);
  });

  it('refuse : corps vide, catégorie inconnue, autre vendeur, annonce vendue ou introuvable, photo douteuse', async () => {
    const { service, annonceRepo } = setup();
    await expect(service.update(V, 'a1', {})).rejects.toMatchObject({
      response: { code: 'ANNONCE_EMPTY_UPDATE', message: ANNONCE_MESSAGES.empty },
    });
    await expect(service.update(V, 'a1', { categorieId: 'c9' })).rejects.toMatchObject({
      response: { errors: { categorieId: ANNONCE_MESSAGES.categorie } },
    });
    await expect(service.update(AUTRE, 'a1', { prix: 1000 })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update(V, 'a1', { photos: [{ publicId: `annonces/${AUTRE}/x.jpg` }] })).rejects.toMatchObject({
      response: { errors: { photos: expect.any(String) } },
    });
    await expect(
      service.update(V, 'a1', {
        photos: [
          { publicId: `annonces/${V}/p1.jpg`, principale: true },
          { publicId: `annonces/${V}/p2.jpg`, principale: true },
        ],
      }),
    ).rejects.toMatchObject({ response: { errors: { photos: ANNONCE_MESSAGES.deuxPrincipales } } });
    annonceRepo.findOne.mockResolvedValueOnce({ statut: AnnonceStatut.VENDUE, vendeurId: V } as never);
    await expect(service.update(V, 'a1', { prix: 1000 })).rejects.toBeInstanceOf(ConflictException);
    annonceRepo.findOne.mockResolvedValueOnce(null as never);
    await expect(service.update(V, 'a1', { prix: 1000 })).rejects.toBeInstanceOf(NotFoundException);
    expect(annonceRepo.update).not.toHaveBeenCalled();
  });

  it('le contrôleur transmet l’utilisateur et l’identifiant', async () => {
    const { service } = setup();
    const c = new AnnoncesController(service, CONFIG, {} as never);
    await expect(c.detail({ id: V } as never, 'a1')).resolves.toMatchObject({ id: 'a1' });
    await expect(c.update({ id: V } as never, 'a1', { prix: 1000 })).resolves.toMatchObject({ prix: 1000 });
  });
});

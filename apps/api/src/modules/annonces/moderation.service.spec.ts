import { ConflictException, NotFoundException } from '@nestjs/common';
import { AdminAction, AnnonceStatut, Role } from '../../common/enums';
import { ModerationService } from './moderation.service';

const ADMIN = { id: 'adm', role: Role.ADMIN };
const V = 'vend';

function setup(statut = AnnonceStatut.EN_ATTENTE, existe = true) {
  const annonce = { id: 'a1', titre: 'HP EliteBook', vendeurId: V, statut };
  const annonceRepo = {
    findOne: jest.fn(async () => (existe ? { ...annonce } : null)),
    update: jest.fn(async () => undefined),
  };
  const userRepo = {
    findOne: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === 'adm'
        ? { id: 'adm', prenom: 'Awa', nom: 'Fall' }
        : { id: V, prenom: 'Moussa', telephone: '771234567', email: 'moussa@exemple.sn' },
    ),
  };
  const logRepo = { insert: jest.fn(async () => undefined) };
  const repos: Record<string, unknown> = { Annonce: annonceRepo, User: userRepo, AdminLog: logRepo };
  const db = {
    transaction: jest.fn(async (fn: (m: unknown) => unknown) =>
      fn({ getRepository: (e: { name: string }) => repos[e.name] }),
    ),
    query: jest.fn(),
  };
  const notifier = { emit: jest.fn() };
  const service = new ModerationService(db as never, notifier as never);
  return { service, db, annonceRepo, logRepo, notifier };
}

describe('ModerationService.moderate (US-20)', () => {
  it('valider : en ligne, publiée maintenant, journalisée, vendeur prévenu', async () => {
    const { service, annonceRepo, logRepo, notifier } = setup();
    await expect(service.moderate(ADMIN, 'a1', 'valider')).resolves.toEqual({
      id: 'a1',
      statut: AnnonceStatut.ACTIVE,
      message: 'Annonce validée : elle est en ligne.',
    });
    expect(annonceRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ lock: { mode: 'pessimistic_write' } }));
    expect(annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { statut: AnnonceStatut.ACTIVE, publieeLe: expect.any(Date), motifRejet: null },
    );
    expect(logRepo.insert).toHaveBeenCalledWith({
      adminId: 'adm',
      adminNom: 'Awa Fall',
      action: AdminAction.ANNONCE_VALIDEE,
      entite: 'ANNONCE',
      entiteId: 'a1',
      details: { titre: 'HP EliteBook', vendeurId: V },
    });
    expect(notifier.emit).toHaveBeenCalledWith('annonce.moderee', {
      annonceId: 'a1',
      titre: 'HP EliteBook',
      decision: 'VALIDEE',
      motif: undefined,
      vendeur: { id: V, prenom: 'Moussa', telephone: '771234567', email: 'moussa@exemple.sn' },
    });
  });

  it('rejeter : motif enregistré, dans le journal et pour le vendeur', async () => {
    const { service, annonceRepo, logRepo, notifier } = setup();
    const r = await service.moderate(ADMIN, 'a1', 'rejeter', 'Photos floues ou absentes');
    expect(r.statut).toBe(AnnonceStatut.REJETEE);
    expect(annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { statut: AnnonceStatut.REJETEE, motifRejet: 'Photos floues ou absentes' },
    );
    expect(logRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AdminAction.ANNONCE_REJETEE,
        details: { titre: 'HP EliteBook', vendeurId: V, motif: 'Photos floues ou absentes' },
      }),
    );
    expect(notifier.emit).toHaveBeenCalledWith(
      'annonce.moderee',
      expect.objectContaining({ decision: 'REJETEE', motif: 'Photos floues ou absentes' }),
    );
  });

  it('déjà traitée (deux admins) → 409 avec le statut, rien modifié ni notifié ; inconnue → 404', async () => {
    const { service, annonceRepo, notifier } = setup(AnnonceStatut.ACTIVE);
    const err = await service.moderate(ADMIN, 'a1', 'rejeter', 'x').catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.getResponse()).toEqual({
      code: 'ANNONCE_DEJA_MODEREE',
      statut: 'ACTIVE',
      message: 'Cette annonce a déjà été traitée (statut : Active).',
    });
    expect(annonceRepo.update).not.toHaveBeenCalled();
    expect(notifier.emit).not.toHaveBeenCalled();
    await expect(
      setup(AnnonceStatut.EN_ATTENTE, false).service.moderate(ADMIN, 'a1', 'valider'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('valider puis émettre : l’événement part après la décision (vendeur prévenu en arrière-plan)', async () => {
    const { service, annonceRepo, notifier } = setup();
    await service.moderate(ADMIN, 'a1', 'valider');
    expect(annonceRepo.update.mock.invocationCallOrder[0]).toBeLessThan(notifier.emit.mock.invocationCallOrder[0]);
  });
});

describe('ModerationService.list / compteParStatut (US-20)', () => {
  const row = (o: object = {}) => ({
    id: 'a1',
    slug: 'hp',
    titre: 'HP',
    description: 'd',
    prix: 1000,
    negociable: false,
    etat: 'NEUF',
    ville: 'Dakar',
    quartier: 'Plateau',
    marque: null,
    annee_achat: null,
    statut: 'EN_ATTENTE',
    motif_rejet: null,
    vues: 0,
    created_at: new Date('2026-12-01'),
    updated_at: new Date('2026-12-02'),
    categorie_nom: 'Ordinateurs portables',
    categorie_slug: 'ordinateurs-portables',
    vendeur_id: V,
    vendeur_prenom: 'Moussa',
    vendeur_nom: 'Diop',
    vendeur_ville: 'Dakar',
    vendeur_statut: 'ACTIF',
    vendeur_depuis: new Date('2026-01-01'),
    photos: [{ url: 'https://res.cloudinary.com/d/image/upload/f_auto,q_auto/v1/p', principale: true }],
    ...o,
  });

  it('en attente : plus anciennes d’abord ; photos en vignette et grande taille ; pas de téléphone', async () => {
    const { service, db } = setup();
    db.query.mockImplementation(async (sql: string) => (sql.includes('count(*)') ? [{ total: 1 }] : [row()]));
    const res = await service.list({});
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('ORDER BY a.updated_at ASC, a.id ASC');
    expect(params).toEqual(['EN_ATTENTE', 50, 0]);
    expect(res.total).toBe(1);
    expect(res.items[0]).toMatchObject({
      enAttenteDepuis: new Date('2026-12-02'),
      categorie: { nom: 'Ordinateurs portables' },
      vendeur: { prenom: 'Moussa', nom: 'Diop' },
    });
    expect(res.items[0].photos[0].thumb).toContain('c_fill,g_auto,ar_4:3,w_480');
    expect(res.items[0].photos[0].large).toContain('c_limit,w_1080');
    expect(JSON.stringify(res)).not.toContain('telephone');
  });

  it('autres statuts : récentes d’abord, pagination ; annonce sans photo', async () => {
    const { service, db } = setup();
    db.query.mockImplementation(async (sql: string) =>
      sql.includes('count(*)') ? [{ total: 0 }] : [row({ photos: null })],
    );
    const res = await service.list({ statut: AnnonceStatut.REJETEE, page: 3, limit: 10 });
    expect(db.query.mock.calls[0][0]).toContain('ORDER BY a.updated_at DESC, a.id DESC');
    expect(db.query.mock.calls[0][1]).toEqual(['REJETEE', 10, 20]);
    expect(res.items[0].photos).toEqual([]);
  });

  it('compte par statut, avec des zéros pour les statuts absents', async () => {
    const { service, db } = setup();
    db.query.mockResolvedValue([{ statut: 'EN_ATTENTE', n: 3 }]);
    await expect(service.compteParStatut()).resolves.toEqual({
      EN_ATTENTE: 3,
      ACTIVE: 0,
      VENDUE: 0,
      ARCHIVEE: 0,
      REJETEE: 0,
    });
  });
});

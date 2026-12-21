import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AdminAction, AnnonceStatut, Role } from '../../common/enums';
import { AnnoncesController } from './annonces.controller';
import { AnnoncesService } from './annonces.service';

const V = '11111111-1111-4111-8111-111111111111';
const AUTRE = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;

function setup(statut = AnnonceStatut.ACTIVE, opts: { existe?: boolean; partagee?: boolean } = {}) {
  const { existe = true, partagee = false } = opts;
  const annonce = {
    id: 'a1',
    vendeurId: V,
    titre: 'HP EliteBook',
    statut,
    motifRejet: 'Photos floues',
    vendueLe: null,
  };
  const photos = [{ publicId: `annonces/${V}/p1.jpg` }, { publicId: `annonces/${V}/p2.jpg` }];
  const annonceRepo = {
    findOne: jest.fn(async () => (existe ? { ...annonce } : null)),
    update: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined),
  };
  const photoRepo = { find: jest.fn(async () => photos) };
  const logRepo = { insert: jest.fn(async () => undefined) };
  const userRepo = { findOne: jest.fn(async () => ({ prenom: 'Awa', nom: 'Fall' })) };
  const repos: Record<string, unknown> = { Annonce: annonceRepo, Photo: photoRepo, AdminLog: logRepo, User: userRepo };
  const m = {
    getRepository: (e: { name: string }) => repos[e.name],
    // Après suppression : p2 est encore utilisée par une autre annonce (si partagee).
    query: jest.fn(async () => (partagee ? [{ public_id: `annonces/${V}/p2.jpg` }] : [])),
  };
  const db = { transaction: jest.fn(async (fn: (x: unknown) => unknown) => fn(m)) };
  const storage = { remove: jest.fn(async () => undefined) };
  const service = new AnnoncesService(db as never, {} as never, storage as never);
  return { service, annonceRepo, logRepo, storage, m };
}

describe('AnnoncesService.changeStatut (US-18)', () => {
  it('marquer vendue : Active → Vendue, date de vente notée', async () => {
    const { service, annonceRepo } = setup();
    await expect(service.changeStatut(V, 'a1', 'vendue')).resolves.toEqual({
      id: 'a1',
      statut: AnnonceStatut.VENDUE,
      message: 'Annonce marquée comme vendue.',
    });
    expect(annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { statut: AnnonceStatut.VENDUE, vendueLe: expect.any(Date) },
    );
    expect(annonceRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ lock: { mode: 'pessimistic_write' } }));
  });

  it('archiver depuis Vendue ; réactiver → En attente, motif effacé', async () => {
    let s = setup(AnnonceStatut.VENDUE);
    expect((await s.service.changeStatut(V, 'a1', 'archiver')).statut).toBe(AnnonceStatut.ARCHIVEE);
    expect(s.annonceRepo.update).toHaveBeenCalledWith({ id: 'a1' }, { statut: AnnonceStatut.ARCHIVEE });
    s = setup(AnnonceStatut.ARCHIVEE);
    const r = await s.service.changeStatut(V, 'a1', 'reactiver');
    expect(r).toMatchObject({ statut: AnnonceStatut.EN_ATTENTE, message: expect.stringContaining('modération') });
    expect(s.annonceRepo.update).toHaveBeenCalledWith(
      { id: 'a1' },
      { statut: AnnonceStatut.EN_ATTENTE, motifRejet: null },
    );
  });

  it('transition interdite → 400 avec message clair, rien n’est modifié', async () => {
    const { service, annonceRepo } = setup(AnnonceStatut.EN_ATTENTE);
    const err = await service.changeStatut(V, 'a1', 'vendue').catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.getResponse()).toEqual({
      code: 'ANNONCE_TRANSITION_INVALIDE',
      message: 'Seule une annonce en ligne peut être marquée comme vendue.',
    });
    expect(annonceRepo.update).not.toHaveBeenCalled();
  });

  it('annonce d’un autre vendeur → 403 ; inexistante → 404', async () => {
    await expect(setup().service.changeStatut(AUTRE, 'a1', 'archiver')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      setup(AnnonceStatut.ACTIVE, { existe: false }).service.changeStatut(V, 'a1', 'archiver'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AnnoncesService.remove (US-18)', () => {
  it('par son vendeur : annonce supprimée, photos effacées du stockage, rien au journal admin', async () => {
    const { service, annonceRepo, logRepo, storage } = setup();
    await service.remove({ id: V, role: Role.VENDEUR }, 'a1');
    expect(annonceRepo.delete).toHaveBeenCalledWith({ id: 'a1' });
    expect(storage.remove).toHaveBeenCalledWith([`annonces/${V}/p1.jpg`, `annonces/${V}/p2.jpg`]);
    expect(logRepo.insert).not.toHaveBeenCalled();
  });

  it('par un admin : journalisée (ANNONCE_SUPPRIMEE) ; une photo encore utilisée ailleurs est gardée', async () => {
    const { service, logRepo, storage } = setup(AnnonceStatut.ACTIVE, { partagee: true });
    await service.remove({ id: ADMIN, role: Role.ADMIN }, 'a1');
    expect(logRepo.insert).toHaveBeenCalledWith({
      adminId: ADMIN,
      adminNom: 'Awa Fall',
      action: AdminAction.ANNONCE_SUPPRIMEE,
      entite: 'ANNONCE',
      entiteId: 'a1',
      details: { titre: 'HP EliteBook', vendeurId: V, statut: AnnonceStatut.ACTIVE },
    });
    expect(storage.remove).toHaveBeenCalledWith([`annonces/${V}/p1.jpg`]);
  });

  it('un autre vendeur → 403, rien supprimé ; un échec du stockage n’annule pas la suppression', async () => {
    const s = setup();
    await expect(s.service.remove({ id: AUTRE, role: Role.VENDEUR }, 'a1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(s.annonceRepo.delete).not.toHaveBeenCalled();
    const t = setup();
    t.storage.remove.mockRejectedValueOnce(new Error('réseau'));
    await expect(t.service.remove({ id: V, role: Role.VENDEUR }, 'a1')).resolves.toBeUndefined();
    expect(t.annonceRepo.delete).toHaveBeenCalled();
  });

  it('inexistante → 404', async () => {
    await expect(
      setup(AnnonceStatut.ACTIVE, { existe: false }).service.remove({ id: V, role: Role.VENDEUR }, 'a1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AnnoncesController (US-18)', () => {
  it('relaie le changement de statut et la suppression', async () => {
    const annonces = {
      changeStatut: jest.fn(async () => ({ id: 'a1', statut: AnnonceStatut.VENDUE, message: 'ok' })),
      remove: jest.fn(async () => undefined),
    };
    const c = new AnnoncesController(annonces as never, CONFIG, {} as never);
    const user = { id: V, role: Role.VENDEUR };
    await c.changeStatut(user, 'a1', { action: 'vendue' });
    expect(annonces.changeStatut).toHaveBeenCalledWith(V, 'a1', 'vendue');
    await c.remove(user, 'a1');
    expect(annonces.remove).toHaveBeenCalledWith(user, 'a1');
  });
});

describe('AnnoncesController.vue (US-19)', () => {
  it('transmet l’identifiant anonyme, l’IP, le navigateur et l’utilisateur éventuel', async () => {
    const vues = { compter: jest.fn(async () => true) };
    const c = new AnnoncesController({} as never, CONFIG, vues as never);
    const req = { ip: '41.82.10.5', get: (h: string) => (h === 'user-agent' ? 'Android' : undefined) };
    await c.vue('a1', { visiteur: 'v1' }, req as never, undefined);
    expect(vues.compter).toHaveBeenCalledWith('a1', { id: 'v1', ip: '41.82.10.5', userAgent: 'Android' }, undefined);
  });
});

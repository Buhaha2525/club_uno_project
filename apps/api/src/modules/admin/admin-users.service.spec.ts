import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AdminAction, Role, UserStatut } from '../../common/enums';
import { AdminUsersService } from './admin-users.service';

const ADMIN = { id: 'adm', role: Role.ADMIN };
const vendeur = (o: object = {}) => ({
  id: 'v1',
  prenom: 'Fatou',
  nom: 'Diop',
  telephone: '773333333',
  role: Role.VENDEUR,
  statut: UserStatut.ACTIF,
  ...o,
});

function setup(cible: object | null = vendeur()) {
  const userRepo = {
    findOne: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === 'adm' ? { prenom: 'Awa', nom: 'Fall' } : cible,
    ),
    update: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined),
  };
  const logRepo = { insert: jest.fn(async () => undefined) };
  const repos: Record<string, unknown> = { User: userRepo, AdminLog: logRepo };
  const m = {
    getRepository: (e: { name: string }) => repos[e.name],
    query: jest.fn(async (sql: string) =>
      sql.includes('public_id') ? [{ public_id: 'annonces/v1/p.jpg' }] : [{ n: 2 }],
    ),
  };
  const db = { transaction: jest.fn(async (fn: (x: unknown) => unknown) => fn(m)), query: jest.fn() };
  const storage = { remove: jest.fn(async () => undefined) };
  return { service: new AdminUsersService(db as never, storage as never), userRepo, logRepo, storage, m, db };
}

describe('AdminUsersService (US-22)', () => {
  it('suspendre un vendeur actif : statut, journal (numéro masqué), message', async () => {
    const { service, userRepo, logRepo } = setup();
    const r = await service.setStatut(ADMIN, 'v1', UserStatut.SUSPENDU);
    expect(r).toMatchObject({ statut: 'SUSPENDU', message: expect.stringContaining('ne peut plus se connecter') });
    expect(userRepo.update).toHaveBeenCalledWith({ id: 'v1' }, { statut: UserStatut.SUSPENDU });
    expect(logRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AdminAction.VENDEUR_SUSPENDU,
        details: { vendeur: 'Fatou Diop', telephone: '+221 77 ••• •• 33', annoncesEnLigne: 2 },
      }),
    );
  });

  it('réactiver un suspendu ; refus : déjà suspendu, déjà actif, non vérifié, admin, inconnu', async () => {
    expect(
      (await setup(vendeur({ statut: UserStatut.SUSPENDU })).service.setStatut(ADMIN, 'v1', UserStatut.ACTIF)).statut,
    ).toBe('ACTIF');
    const cas: Array<[object | null, UserStatut.SUSPENDU | UserStatut.ACTIF, unknown]> = [
      [vendeur({ statut: UserStatut.SUSPENDU }), UserStatut.SUSPENDU, ConflictException],
      [vendeur(), UserStatut.ACTIF, ConflictException],
      [vendeur({ statut: UserStatut.EN_ATTENTE_OTP }), UserStatut.SUSPENDU, ConflictException],
      [vendeur({ statut: UserStatut.EN_ATTENTE_OTP }), UserStatut.ACTIF, ConflictException],
      [vendeur({ role: Role.ADMIN }), UserStatut.SUSPENDU, ForbiddenException],
      [null, UserStatut.SUSPENDU, NotFoundException],
    ];
    for (const [cible, statut, erreur] of cas)
      await expect(setup(cible).service.setStatut(ADMIN, 'v1', statut)).rejects.toBeInstanceOf(erreur as never);
  });

  it('supprimer : journal, codes SMS, compte (cascade), puis photos ; échec du stockage sans effet', async () => {
    const { service, userRepo, logRepo, storage, m } = setup();
    await service.remove(ADMIN, 'v1');
    expect(logRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AdminAction.VENDEUR_SUPPRIME,
        details: expect.objectContaining({ annoncesSupprimees: 2 }),
      }),
    );
    expect(m.query).toHaveBeenCalledWith('DELETE FROM otp_codes WHERE telephone = $1', ['773333333']);
    expect(userRepo.delete).toHaveBeenCalledWith({ id: 'v1' });
    expect(storage.remove).toHaveBeenCalledWith(['annonces/v1/p.jpg']);
    const t = setup();
    t.storage.remove.mockRejectedValueOnce(new Error('réseau'));
    await expect(t.service.remove(ADMIN, 'v1')).resolves.toBeUndefined();
    await expect(setup(vendeur({ role: Role.ADMIN })).service.remove(ADMIN, 'v1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('liste : vendeurs seulement, recherche par numéro complet ou par nom / ville, numéro masqué', async () => {
    const { service, db } = setup();
    db.query.mockImplementation(async (sql: string) =>
      sql.includes('count(*)::int AS total')
        ? [{ total: 1 }]
        : [
            {
              id: 'v1',
              prenom: 'Fatou',
              nom: 'Diop',
              telephone: '773333333',
              ville: 'Thiès',
              statut: 'ACTIF',
              created_at: new Date(0),
              total: 3,
              actives: 2,
              en_attente: 1,
            },
          ],
    );
    const res = await service.list({ q: '77 333 33 33', statut: UserStatut.ACTIF });
    expect(db.query.mock.calls[0][0]).toContain(`u.role = 'VENDEUR'`);
    expect(db.query.mock.calls[0][1]).toEqual(['ACTIF', '773333333', 50, 0]);
    expect(res.items[0]).toMatchObject({
      telephoneMasque: '+221 77 ••• •• 33',
      annonces: { total: 3, actives: 2, enAttente: 1 },
    });
    await service.list({ q: 'Thiès', page: 2, limit: 10 });
    expect(db.query.mock.calls[2][1]).toEqual(['%Thiès%', 10, 10]);
  });
});

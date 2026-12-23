import { Role } from '../../common/enums';
import { ROLES_KEY } from '../../common/auth/roles.guard';
import { UsersService } from '../users/users.service';
import { AdminController } from './admin.controller';

describe('AdminController', () => {
  it('est réservé aux administrateurs', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController)).toEqual([Role.ADMIN]);
  });

  it('compteurs : vendeurs par statut, annonces par statut, total des vues', async () => {
    const users = { countByStatut: jest.fn().mockResolvedValue({ ACTIF: 5, EN_ATTENTE_OTP: 2, SUSPENDU: 1 }) };
    const vues = { total: jest.fn().mockResolvedValue(1250) };
    const moderation = {
      compteParStatut: jest.fn().mockResolvedValue({ EN_ATTENTE: 3, ACTIVE: 25, VENDUE: 2, ARCHIVEE: 1, REJETEE: 4 }),
    };
    const res = await new AdminController(
      users as unknown as UsersService,
      vues as never,
      moderation as never,
      {} as never,
      {} as never,
    ).stats();
    expect(res).toEqual({
      vendeurs: { total: 8, actifs: 5, enAttenteVerification: 2, suspendus: 1 },
      annonces: { enAttente: 3, actives: 25, vendues: 2, archivees: 1, rejetees: 4, vuesTotal: 1250 },
    });
  });

  it('relaie la file, la validation et le rejet (avec motif) au service de modération', async () => {
    const moderation = {
      list: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 }),
      moderate: jest.fn().mockResolvedValue({ id: 'a1', statut: 'ACTIVE', message: 'ok' }),
    };
    const c = new AdminController({} as never, {} as never, moderation as never, {} as never, {} as never);
    const admin = { id: 'adm', role: Role.ADMIN };
    await c.annonces({});
    expect(moderation.list).toHaveBeenCalledWith({});
    await c.valider(admin, 'a1');
    expect(moderation.moderate).toHaveBeenLastCalledWith(admin, 'a1', 'valider');
    await c.rejeter(admin, 'a1', { motif: 'Photos floues' });
    expect(moderation.moderate).toHaveBeenLastCalledWith(admin, 'a1', 'rejeter', 'Photos floues');
  });
});

describe('AdminController — catégories et vendeurs (US-22)', () => {
  it('relaie aux services', async () => {
    const categories = {
      list: jest.fn(async () => []),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
    };
    const vendeurs = {
      list: jest.fn(async () => ({})),
      setStatut: jest.fn(async () => ({})),
      remove: jest.fn(async () => undefined),
    };
    const c = new AdminController({} as never, {} as never, {} as never, categories as never, vendeurs as never);
    const admin = { id: 'adm', role: Role.ADMIN };
    await c.listCategories();
    await c.createCategory(admin, { nom: 'Consoles' });
    expect(categories.create).toHaveBeenCalledWith(admin, 'Consoles');
    await c.updateCategory(admin, 'c1', { actif: false });
    expect(categories.update).toHaveBeenCalledWith(admin, 'c1', { actif: false });
    await c.listUsers({ q: 'x' });
    expect(vendeurs.list).toHaveBeenCalledWith({ q: 'x' });
    await c.setUserStatut(admin, 'v1', { statut: 'SUSPENDU' as never });
    expect(vendeurs.setStatut).toHaveBeenCalledWith(admin, 'v1', 'SUSPENDU');
    await c.removeUser(admin, 'v1');
    expect(vendeurs.remove).toHaveBeenCalledWith(admin, 'v1');
  });
});

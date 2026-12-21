import { Role } from '../../common/enums';
import { ROLES_KEY } from '../../common/auth/roles.guard';
import { UsersService } from '../users/users.service';
import { AdminController } from './admin.controller';

describe('AdminController', () => {
  it('est réservé aux administrateurs', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController)).toEqual([Role.ADMIN]);
  });

  it('résume les comptes vendeurs par statut et le total des vues (US-19)', async () => {
    const users = { countByStatut: jest.fn().mockResolvedValue({ ACTIF: 5, EN_ATTENTE_OTP: 2, SUSPENDU: 1 }) };
    const vues = { total: jest.fn().mockResolvedValue(1250) };
    const res = await new AdminController(users as unknown as UsersService, vues as never).stats();
    expect(res).toEqual({
      vendeurs: { total: 8, actifs: 5, enAttenteVerification: 2, suspendus: 1 },
      annonces: { vuesTotal: 1250 },
    });
  });
});

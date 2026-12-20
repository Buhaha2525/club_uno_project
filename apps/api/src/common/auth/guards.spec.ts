import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../modules/users/users.service';
import { Role, UserStatut } from '../enums';
import { JwtAuthGuard, OptionalAuthGuard } from './jwt-auth.guard';
import { RolesGuard, ROLES_KEY } from './roles.guard';

const ctxFor = (req: object, handlerRoles?: Role[]) => {
  const handler = () => undefined;
  if (handlerRoles) Reflect.defineMetadata(ROLES_KEY, handlerRoles, handler);
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
};

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: 's', signOptions: { expiresIn: '1h' } });
  let users: { findById: jest.Mock };
  let guard: JwtAuthGuard;
  const bearer = (t: string) => ({ headers: { authorization: `Bearer ${t}` } }) as { headers: object; user?: unknown };

  beforeEach(() => {
    users = { findById: jest.fn().mockResolvedValue({ id: 'u1', role: Role.VENDEUR, statut: UserStatut.ACTIF }) };
    guard = new JwtAuthGuard(jwt, users as unknown as UsersService);
  });

  it('accepte un jeton valide et attache l’utilisateur (rôle lu en base)', async () => {
    users.findById.mockResolvedValue({ id: 'u1', role: Role.ADMIN, statut: UserStatut.ACTIF });
    const req = bearer(jwt.sign({ sub: 'u1', role: Role.VENDEUR }));
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1', role: Role.ADMIN });
  });

  it.each([
    [{ headers: {} }, 'AUTH_REQUIRED'],
    [{ headers: { authorization: 'Basic abc' } }, 'AUTH_REQUIRED'],
    [bearer('n.importe.quoi'), 'SESSION_EXPIRED'],
    [bearer(new JwtService({ secret: 'autre' }).sign({ sub: 'u1' })), 'SESSION_EXPIRED'],
    [bearer(jwt.sign({ sub: 'u1' }, { expiresIn: -10 })), 'SESSION_EXPIRED'],
  ])('refuse en 401 (%#)', async (req, code) => {
    await expect(guard.canActivate(ctxFor(req))).rejects.toMatchObject({ response: { code } });
    await expect(guard.canActivate(ctxFor(req))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuse un compte supprimé depuis la connexion (401)', async () => {
    users.findById.mockResolvedValue(null);
    await expect(guard.canActivate(ctxFor(bearer(jwt.sign({ sub: 'u1' }))))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('refuse un compte suspendu depuis la connexion (403)', async () => {
    users.findById.mockResolvedValue({ id: 'u1', role: Role.VENDEUR, statut: UserStatut.SUSPENDU });
    await expect(guard.canActivate(ctxFor(bearer(jwt.sign({ sub: 'u1' }))))).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('laisse passer sans @Roles', () => {
    expect(guard.canActivate(ctxFor({ user: { id: 'u', role: Role.VENDEUR } }))).toBe(true);
  });

  it('laisse passer le bon rôle', () => {
    expect(guard.canActivate(ctxFor({ user: { id: 'u', role: Role.ADMIN } }, [Role.ADMIN]))).toBe(true);
  });

  it.each([{ user: { id: 'u', role: Role.VENDEUR } }, {}])('refuse en 403 sinon (%#)', (req) => {
    expect(() => guard.canActivate(ctxFor(req, [Role.ADMIN]))).toThrow(ForbiddenException);
  });
});

describe('OptionalAuthGuard (US-14)', () => {
  const jwt = new JwtService({ secret: 's', signOptions: { expiresIn: '1h' } });
  const users = { findById: jest.fn() };
  const guard = new OptionalAuthGuard(new JwtAuthGuard(jwt, users as unknown as UsersService));

  it('sans jeton : visiteur anonyme', async () => {
    const req: { headers: object; user?: unknown } = { headers: {} };
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('jeton valide : utilisateur reconnu', async () => {
    users.findById.mockResolvedValue({ id: 'u1', role: Role.ADMIN, statut: UserStatut.ACTIF });
    const req: { headers: object; user?: unknown } = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: 'u1' })}` },
    };
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1', role: Role.ADMIN });
  });

  it('jeton invalide ou compte suspendu : visiteur anonyme, sans erreur', async () => {
    const req: { headers: object; user?: unknown } = { headers: { authorization: 'Bearer faux' } };
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
    users.findById.mockResolvedValue({ id: 'u1', role: Role.VENDEUR, statut: UserStatut.SUSPENDU });
    const req2: { headers: object; user?: unknown } = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: 'u1' })}` },
    };
    await expect(guard.canActivate(ctxFor(req2))).resolves.toBe(true);
    expect(req2.user).toBeUndefined();
  });
});

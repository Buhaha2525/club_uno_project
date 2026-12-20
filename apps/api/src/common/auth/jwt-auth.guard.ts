import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { UsersService } from '../../modules/users/users.service';
import { UserStatut } from '../enums';
import { AUTH_MESSAGES, AuthUser, JwtPayload } from './auth-user';

/**
 * Vérifie le jeton « Authorization: Bearer … » et recharge l'utilisateur en base :
 * un compte suspendu ou supprimé après la connexion perd l'accès immédiatement,
 * sans attendre l'expiration du jeton (24 h).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token)
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: AUTH_MESSAGES.required });

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: AUTH_MESSAGES.expired });
    }

    const user = await this.users.findById(payload.sub);
    if (!user || user.statut === UserStatut.EN_ATTENTE_OTP)
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: AUTH_MESSAGES.expired });
    if (user.statut === UserStatut.SUSPENDU)
      throw new ForbiddenException({ code: 'ACCOUNT_SUSPENDED', message: AUTH_MESSAGES.suspended });

    // Le rôle vient de la base, pas du jeton : un changement de rôle s'applique tout de suite.
    req.user = { id: user.id, role: user.role };
    return true;
  }
}

/**
 * Route publique qui reconnaît quand même l'utilisateur connecté (aperçu d'une annonce non publiée
 * par son vendeur ou un admin, US-14). Sans jeton, ou avec un jeton invalide, expiré ou d'un compte
 * suspendu : la requête continue en visiteur anonyme, sans erreur.
 */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly guard: JwtAuthGuard) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!req.headers.authorization) return true;
    try {
      await this.guard.canActivate(ctx);
    } catch {
      req.user = undefined;
    }
    return true;
  }
}

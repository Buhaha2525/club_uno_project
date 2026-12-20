import { ApiBearerAuth } from '@nestjs/swagger';
import { applyDecorators, createParamDecorator, ExecutionContext, UseGuards } from '@nestjs/common';
import { Role } from '../enums';
import { AuthUser } from './auth-user';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Roles, RolesGuard } from './roles.guard';

/**
 * Protège une route ou un contrôleur.
 *   @Auth()             → tout utilisateur connecté
 *   @Auth(Role.ADMIN)   → administrateurs uniquement
 */
export const Auth = (...roles: Role[]) =>
  applyDecorators(ApiBearerAuth(), Roles(...roles), UseGuards(JwtAuthGuard, RolesGuard));

/** Utilisateur connecté (injecté par JwtAuthGuard). */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

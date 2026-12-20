import { Role } from '../enums';

/** Utilisateur authentifié, attaché à la requête par JwtAuthGuard. */
export interface AuthUser {
  id: string;
  role: Role;
}

export interface JwtPayload {
  sub: string;
  role: Role;
}

export const AUTH_MESSAGES = {
  required: 'Connectez-vous pour continuer.',
  expired: 'Votre session a expiré. Reconnectez-vous.',
  suspended: 'Compte suspendu. Contactez le support.',
  forbidden: 'Vous n’avez pas accès à cette page.',
};

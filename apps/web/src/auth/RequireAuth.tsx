import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Role } from '../lib/session';
import { useAuth } from './AuthContext';
import { AUTH_MESSAGES, HOME_BY_ROLE } from './messages';

/** Protège une route : connexion obligatoire, et rôle requis si `role` est donné. */
export function RequireAuth({ role, children }: { role?: Role; children: ReactNode }) {
  const { user, notice } = useAuth();
  const location = useLocation();
  if (!user) {
    return (
      <Navigate
        to="/connexion"
        replace
        state={{ from: location.pathname, message: notice ?? AUTH_MESSAGES.required }}
      />
    );
  }
  // Mauvais rôle (ex. un vendeur sur /admin) : retour à son propre espace, avec un message.
  if (role && user.role !== role)
    return <Navigate to={HOME_BY_ROLE[user.role]} replace state={{ message: AUTH_MESSAGES.forbidden }} />;
  return <>{children}</>;
}

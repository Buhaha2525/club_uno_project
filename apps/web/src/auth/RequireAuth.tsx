import { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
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
  if (role && user.role !== role) {
    return (
      <main className="page">
        <h1>Accès refusé</h1>
        <p className="sub">Vous n’avez pas accès à cette page.</p>
        <Link to={HOME_BY_ROLE[user.role]}>Retour à mon espace</Link>
      </main>
    );
  }
  return <>{children}</>;
}

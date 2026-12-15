import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, SESSION_EXPIRED_EVENT } from '../api/client';
import { clearSession, isExpired, readSession, saveSession, Session, SessionUser, tokenExpiry } from '../lib/session';
import { AUTH_MESSAGES } from './messages';

interface AuthValue {
  user: SessionUser | null;
  /** Raison de la dernière déconnexion (session expirée, compte suspendu…), affichée sur /connexion. */
  notice: string | null;
  signIn: (s: Session) => void;
  signOut: (message?: string) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

interface State {
  session: Session | null;
  notice: string | null;
}

function initialState(): State {
  const s = readSession();
  if (s && isExpired(s)) {
    clearSession();
    return { session: null, notice: AUTH_MESSAGES.expired };
  }
  return { session: s, notice: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [{ session, notice }, setState] = useState<State>(initialState);

  const signIn = useCallback((s: Session) => {
    saveSession(s);
    setState({ session: s, notice: null });
  }, []);

  const signOut = useCallback(
    (message: string = AUTH_MESSAGES.loggedOut) => {
      clearSession();
      setState({ session: null, notice: message });
      navigate('/connexion', { replace: true, state: { message } });
    },
    [navigate],
  );

  const expire = useCallback(() => {
    // Garde la page demandée pour y revenir après reconnexion.
    clearSession();
    setState({ session: null, notice: AUTH_MESSAGES.expired });
    navigate('/connexion', {
      replace: true,
      state: { message: AUTH_MESSAGES.expired, from: location.pathname },
    });
  }, [navigate, location.pathname]);

  // Jeton refusé par l'API (401) → déconnexion propre.
  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, [expire]);

  // Expiration prévue du JWT (24 h, ou JWT_EXPIRES_IN) → déconnexion même sans appel à l'API.
  useEffect(() => {
    if (!session) return;
    const exp = tokenExpiry(session.accessToken) ?? 0;
    const t = setTimeout(expire, Math.min(Math.max(exp - Date.now(), 0), 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [session, expire]);

  // Au chargement d'une session existante : le compte existe-t-il encore, n'est-il pas suspendu ?
  // (un 401 est traité par l'événement ci-dessus)
  useEffect(() => {
    if (!readSession()) return;
    api('/auth/me').catch((err) => {
      if (err instanceof ApiError && err.status === 403) signOut(err.message || AUTH_MESSAGES.suspended);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({ user: session?.user ?? null, notice, signIn, signOut }),
    [session, notice, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}

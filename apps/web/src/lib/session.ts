/** Session (JWT 24 h) gardée dans le navigateur : localStorage, clé `secondtech.session`. */
export type Role = 'VENDEUR' | 'ADMIN';

export interface SessionUser {
  id: string;
  prenom: string;
  nom: string;
  ville: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  user: SessionUser;
}

const KEY = 'secondtech.session';

export function saveSession(s: Session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* navigation privée stricte : la session reste valable pour cette page uniquement */
  }
}

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Session) : null;
    return s && typeof s.accessToken === 'string' && s.user ? s : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* rien à effacer */
  }
}

/** Date d'expiration (ms) lue dans le jeton, sans vérifier la signature (c'est le rôle de l'API). */
export function tokenExpiry(token: string): number | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export const isExpired = (s: Session, now = Date.now()) => {
  const exp = tokenExpiry(s.accessToken);
  return exp === null || exp <= now;
};

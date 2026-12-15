/** Session vendeur (JWT 24 h). Stockée dans le navigateur ; US-03 ajoutera la déconnexion et l'expiration. */
export interface SessionUser {
  id: string;
  prenom: string;
  nom: string;
  ville: string;
  role: 'VENDEUR' | 'ADMIN';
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
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

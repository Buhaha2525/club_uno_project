import { clearSession, readSession } from '../lib/session';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Adresse publique de l'API (liens de partage, US-16). */
export const API_BASE = BASE.replace(/\/$/, '');

/** Émis quand l'API refuse le jeton (expiré, invalide) : AuthProvider déconnecte et renvoie vers /connexion. */
export const SESSION_EXPIRED_EVENT = 'secondtech:session-expiree';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Record<string, string> = {},
    public body: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get code(): string | undefined {
    return typeof this.body.code === 'string' ? this.body.code : undefined;
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('Content-Type', 'application/json');
  const token = readSession()?.accessToken;
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
  } catch {
    throw new ApiError(0, 'Connexion impossible. Vérifiez votre connexion internet et réessayez.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof body.message === 'string' ? body.message : 'Une erreur est survenue. Réessayez.';
    // 401 sur une route protégée alors qu'on envoyait un jeton : la session n'est plus valable.
    if (res.status === 401 && token && body.code !== 'BAD_CREDENTIALS') {
      clearSession();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(res.status, message, body.errors ?? {}, body);
  }
  return body as T;
}

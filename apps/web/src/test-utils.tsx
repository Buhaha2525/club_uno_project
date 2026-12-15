import { Session } from './lib/session';

/** JWT non signé, suffisant pour le front qui ne lit que `exp`. */
export function fakeJwt(expiresInS = 3600, payload: object = {}) {
  const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: 'u1', iat: now, exp: now + expiresInS, ...payload })}.sig`;
}

export function fakeSession(role: 'VENDEUR' | 'ADMIN' = 'VENDEUR', expiresInS = 3600): Session {
  return {
    accessToken: fakeJwt(expiresInS, { role }),
    user: { id: 'u1', prenom: role === 'ADMIN' ? 'Awa' : 'Moussa', nom: 'Diop', ville: 'Dakar', role },
  };
}

export const respond = (status: number, body: object) => new Response(JSON.stringify(body), { status });

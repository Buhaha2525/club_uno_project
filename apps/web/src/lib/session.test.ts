import { fakeJwt, fakeSession } from '../test-utils';
import { clearSession, isExpired, readSession, saveSession, tokenExpiry } from './session';

beforeEach(() => localStorage.clear());

describe('session', () => {
  it('enregistre, relit et efface la session', () => {
    const s = fakeSession();
    saveSession(s);
    expect(readSession()).toEqual(s);
    clearSession();
    expect(readSession()).toBeNull();
  });

  it('ignore une valeur corrompue', () => {
    localStorage.setItem('secondtech.session', '{pas du json');
    expect(readSession()).toBeNull();
    localStorage.setItem('secondtech.session', '{"user":{}}');
    expect(readSession()).toBeNull();
  });

  it('lit l’expiration du jeton', () => {
    const exp = tokenExpiry(fakeJwt(60))!;
    expect(exp - Date.now()).toBeGreaterThan(55_000);
    expect(tokenExpiry('pas-un-jwt')).toBeNull();
    expect(isExpired(fakeSession('VENDEUR', 60))).toBe(false);
    expect(isExpired(fakeSession('VENDEUR', -1))).toBe(true);
    expect(isExpired({ ...fakeSession(), accessToken: 'x' })).toBe(true);
  });
});

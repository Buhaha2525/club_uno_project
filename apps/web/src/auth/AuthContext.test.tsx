import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { api } from '../api/client';
import { readSession, saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { AuthProvider, useAuth } from './AuthContext';
import { RequireAuth } from './RequireAuth';
import { SpacePage } from '../pages/SpacePage';

function Login() {
  const { state } = useLocation() as { state: { message?: string; from?: string } | null };
  return (
    <p>
      page connexion — {state?.message} — {state?.from}
    </p>
  );
}

function CallApi() {
  return (
    <button type="button" onClick={() => api('/annonces').catch(() => undefined)}>
      appeler
    </button>
  );
}

function setup(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/connexion" element={<Login />} />
          <Route
            path="/vendeur"
            element={
              <RequireAuth>
                <SpacePage titre="Espace vendeur" carte="US-17" />
                <CallApi />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth role="ADMIN">
                <p>back-office</p>
              </RequireAuth>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Routes protégées', () => {
  it('redirige vers /connexion sans session, en gardant la page demandée', () => {
    setup('/vendeur');
    expect(screen.getByText(/page connexion — Connectez-vous pour continuer. — \/vendeur/)).toBeInTheDocument();
  });

  it('ouvre l’espace vendeur avec une session valide (et vérifie le compte via /auth/me)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession());
    setup('/vendeur');
    expect(screen.getByText('Bonjour Moussa 👋')).toBeInTheDocument();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toMatch(/\/auth\/me$/);
    expect(new Headers(spy.mock.calls[0][1]!.headers).get('Authorization')).toMatch(/^Bearer /);
  });

  it('un vendeur qui ouvre /admin est renvoyé vers son espace (US-20)', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession('VENDEUR'));
    setup('/admin');
    expect(screen.getByRole('heading', { name: 'Espace vendeur' })).toBeInTheDocument();
    expect(screen.queryByText('back-office')).not.toBeInTheDocument();
  });

  it('ouvre le back-office à un administrateur', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession('ADMIN'));
    setup('/admin');
    expect(screen.getByText('back-office')).toBeInTheDocument();
  });

  it('se déconnecte proprement', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession());
    setup('/vendeur');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(screen.getByText(/Vous êtes déconnecté/)).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });
});

describe('Expiration de la session', () => {
  it('écarte une session déjà expirée au chargement', () => {
    saveSession(fakeSession('VENDEUR', -10));
    setup('/vendeur');
    expect(screen.getByText(/Votre session a expiré/)).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });

  it('déconnecte à l’heure d’expiration du jeton (ex. JWT_EXPIRES_IN=1m)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession('VENDEUR', 60));
    setup('/vendeur');
    expect(screen.getByText('Espace vendeur')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    expect(screen.getByText(/Votre session a expiré. Reconnectez-vous. — \/vendeur/)).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });

  it('déconnecte quand l’API répond 401 (jeton refusé)', async () => {
    saveSession(fakeSession());
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(respond(200, {}))
      .mockResolvedValueOnce(respond(401, { code: 'SESSION_EXPIRED', message: 'Votre session a expiré.' }));
    setup('/vendeur');
    await userEvent.setup().click(screen.getByRole('button', { name: 'appeler' }));
    expect(await screen.findByText(/Votre session a expiré. Reconnectez-vous./)).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });

  it('déconnecte un compte suspendu entre-temps (403 sur /auth/me)', async () => {
    saveSession(fakeSession());
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(403, { code: 'ACCOUNT_SUSPENDED', message: 'Compte suspendu. Contactez le support.' }),
    );
    setup('/vendeur');
    expect(await screen.findByText(/Compte suspendu. Contactez le support./)).toBeInTheDocument();
    expect(readSession()).toBeNull();
  });
});

describe('useAuth', () => {
  it('exige un AuthProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Orphan = () => <p>{useAuth().user?.prenom}</p>;
    expect(() => render(<Orphan />)).toThrow(/AuthProvider/);
  });
});

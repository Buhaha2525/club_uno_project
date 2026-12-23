import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { readSession, saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { LoginPage } from './LoginPage';

function Where() {
  const { pathname, state } = useLocation();
  return (
    <p>
      page {pathname} {JSON.stringify(state)}
    </p>
  );
}

function setup(state: object | null = null) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/connexion', state }]}>
      <AuthProvider>
        <Routes>
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const fill = async (tel: string, pwd: string) => {
  const user = userEvent.setup();
  if (tel) await user.type(screen.getByLabelText('Téléphone'), tel);
  if (pwd) await user.type(screen.getByLabelText('Mot de passe'), pwd);
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('<LoginPage />', () => {
  it('connecte un vendeur et ouvre /vendeur', async () => {
    const session = fakeSession('VENDEUR');
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, session));
    setup();
    await fill('771234567', 'motdepasse');
    await waitFor(() => expect(screen.getByText(/page \/vendeur/)).toBeInTheDocument());
    expect(spy.mock.calls[0][0]).toMatch(/\/auth\/login$/);
    expect(JSON.parse(spy.mock.calls[0][1]!.body as string)).toEqual({
      telephone: '77 123 45 67',
      password: 'motdepasse',
    });
    expect(readSession()).toEqual(session);
  });

  it('envoie un administrateur vers /admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, fakeSession('ADMIN')));
    setup();
    await fill('770000000', 'motdepasse');
    await waitFor(() => expect(screen.getByText(/page \/admin/)).toBeInTheDocument());
  });

  it('ramène à la page demandée avant la connexion', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, fakeSession()));
    setup({ from: '/vendeur/annonces', message: 'Connectez-vous pour continuer.' });
    expect(screen.getByRole('status')).toHaveTextContent('Connectez-vous pour continuer.');
    await fill('771234567', 'motdepasse');
    await waitFor(() => expect(screen.getByText(/page \/vendeur\/annonces/)).toBeInTheDocument());
  });

  it('n’envoie pas un vendeur vers une page admin demandée', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, fakeSession()));
    setup({ from: '/admin' });
    await fill('771234567', 'motdepasse');
    await waitFor(() => expect(screen.getByText(/page \/vendeur/)).toBeInTheDocument());
  });

  it('n’envoie pas un administrateur dans l’espace vendeur d’une session précédente', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, fakeSession('ADMIN')));
    setup({ from: '/vendeur' });
    await fill('770000000', 'motdepasse');
    await waitFor(() => expect(screen.getByText(/page \/admin/)).toBeInTheDocument());
  });

  it('vérifie les champs avant d’appeler l’API', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    setup();
    await fill('', '');
    expect(screen.getByText('Saisissez votre numéro de téléphone')).toBeInTheDocument();
    expect(screen.getByText('Saisissez votre mot de passe')).toBeInTheDocument();
    expect(screen.getByLabelText('Téléphone')).toHaveFocus();
    await fill('791234567', 'x');
    expect(screen.getByText(/Numéro sénégalais invalide/)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('affiche « Numéro ou mot de passe incorrect » et vide le mot de passe', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(401, { code: 'BAD_CREDENTIALS', message: 'Numéro ou mot de passe incorrect' }),
    );
    setup();
    await fill('771234567', 'mauvais');
    expect(await screen.findByRole('alert')).toHaveTextContent('Numéro ou mot de passe incorrect');
    expect(screen.getByLabelText('Mot de passe')).toHaveValue('');
    expect(screen.getByLabelText('Mot de passe')).toHaveFocus();
    expect(readSession()).toBeNull();
  });

  it('affiche le message du compte suspendu', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(403, { code: 'ACCOUNT_SUSPENDED', message: 'Compte suspendu. Contactez le support.' }),
    );
    setup();
    await fill('771234567', 'motdepasse');
    expect(await screen.findByRole('alert')).toHaveTextContent('Compte suspendu. Contactez le support.');
  });

  it('envoie vers la vérification si le numéro n’a jamais été vérifié', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(403, {
        code: 'OTP_REQUIRED',
        message: 'Votre numéro n’est pas encore vérifié : un code vient de vous être envoyé par SMS.',
        telephone: '771234567',
        telephoneMasque: '+221 77 ••• •• 67',
      }),
    );
    setup();
    await fill('771234567', 'motdepasse');
    const page = await screen.findByText(/page \/verification/);
    expect(page).toHaveTextContent('"telephone":"771234567"');
    expect(page).toHaveTextContent('pas encore vérifié');
  });

  it('affiche les erreurs de champ renvoyées par l’API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(400, { message: 'Données invalides', errors: { password: 'Mot de passe trop long' } }),
    );
    setup();
    await fill('771234567', 'x');
    expect(await screen.findByText('Mot de passe trop long')).toBeInTheDocument();
  });

  it('signale une coupure réseau', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    setup();
    await fill('771234567', 'x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion impossible');
  });

  it('affiche / masque le mot de passe', async () => {
    setup();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('type', 'text');
  });

  it('redirige un utilisateur déjà connecté vers son espace', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    saveSession(fakeSession('ADMIN'));
    setup();
    expect(screen.getByText(/page \/admin/)).toBeInTheDocument();
  });
});

describe('<LoginPage /> — compte suspendu par l’admin (US-22)', () => {
  it('renvoyé à la connexion avec « Compte suspendu » : affiché en alerte, pas en information', () => {
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/connexion', state: { message: 'Compte suspendu. Contactez le support.' } }]}
      >
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Compte suspendu. Contactez le support.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

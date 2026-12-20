import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { VendeurPage } from './VendeurPage';

const setup = (state: object | null = null) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/vendeur', state }]}>
      <AuthProvider>
        <VendeurPage />
      </AuthProvider>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  saveSession(fakeSession());
});
afterEach(() => vi.restoreAllMocks());

describe('<VendeurPage />', () => {
  it('affiche le message de publication et mes annonces avec leur statut', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/vendeur/annonces')
        ? respond(200, [
            {
              id: 'a1',
              titre: 'HP EliteBook',
              prix: 185000,
              statut: 'EN_ATTENTE',
              motifRejet: null,
              photo: 'http://x/p.jpg',
              thumb: 'http://x/4x3/p.jpg',
              nbPhotos: 3,
            },
            {
              id: 'a2',
              titre: 'Souris',
              prix: 5000,
              statut: 'REJETEE',
              motifRejet: 'Photos floues',
              photo: null,
              nbPhotos: 1,
            },
          ])
        : respond(200, {}),
    );
    setup({ message: 'Annonce envoyée ✓ Elle sera visible après validation.' });
    expect(screen.getByRole('status')).toHaveTextContent('Annonce envoyée ✓');
    expect(await screen.findByText('HP EliteBook')).toBeInTheDocument();
    expect(screen.getByText('185 000 FCFA')).toBeInTheDocument();
    expect(screen.getByText('En attente')).toBeInTheDocument();
    expect(screen.getByText('3 photo(s)')).toBeInTheDocument();
    expect(document.querySelector('img.thumb-43')).toHaveAttribute('src', 'http://x/4x3/p.jpg');
    expect(screen.getByText('Motif : Photos floues')).toBeInTheDocument();
  });

  it('invite à déposer quand il n’y a aucune annonce, et signale une erreur', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) =>
        String(url).endsWith('/vendeur/annonces') ? respond(200, []) : respond(200, {}),
      );
    const view = setup({ bienvenue: true });
    expect(screen.getByText(/Numéro vérifié/)).toBeInTheDocument();
    expect(await screen.findByText(/pas encore d’annonce/)).toBeInTheDocument();
    view.unmount();
    spy.mockImplementation(async (url) =>
      String(url).endsWith('/vendeur/annonces') ? respond(500, { message: 'Oups' }) : respond(200, {}),
    );
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Oups');
  });
});

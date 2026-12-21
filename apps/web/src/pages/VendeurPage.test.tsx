import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { VendeurPage } from './VendeurPage';

function Where() {
  const { pathname } = useLocation();
  return <p>page {pathname}</p>;
}

const setup = (state: object | null = null, search = '') =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/vendeur', search, state }]}>
      <AuthProvider>
        <Routes>
          <Route path="/vendeur" element={<VendeurPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

const annonce = (id: string, statut: string, o: object = {}) => ({
  id,
  slug: `annonce-${id}`,
  titre: `Annonce ${id}`,
  prix: 185000,
  statut,
  motifRejet: null,
  vues: 3,
  createdAt: '2026-12-01T10:00:00Z',
  photo: null,
  nbPhotos: 1,
  ...o,
});
const LISTE = [
  annonce('a1', 'EN_ATTENTE', { titre: 'HP EliteBook', photo: 'http://x/p.jpg', thumb: 'http://x/4x3/p.jpg', vues: 0 }),
  annonce('a2', 'ACTIVE', { vues: 1 }),
  annonce('a3', 'ACTIVE', { vues: 1250 }),
  annonce('a4', 'VENDUE'),
  annonce('a5', 'ARCHIVEE'),
  annonce('a6', 'REJETEE', { titre: 'Souris', motifRejet: 'Photos floues' }),
];
const mock = (body: object, status = 200) =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) =>
      String(url).endsWith('/vendeur/annonces') ? respond(status, body) : respond(200, {}),
    );

beforeEach(() => {
  localStorage.clear();
  saveSession(fakeSession());
});
afterEach(() => vi.restoreAllMocks());

describe('<VendeurPage /> (US-17)', () => {
  it('accueille le vendeur, rappelle la modération et liste toutes ses annonces', async () => {
    mock(LISTE);
    setup({ message: 'Annonce envoyée ✓ Elle sera visible après validation.' });
    expect(screen.getByText('Bonjour Moussa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle annonce' })).toHaveAttribute('href', '/deposer');
    expect(screen.getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Annonce envoyée ✓');
    expect(screen.getByText('Toute modification d’une annonce la renvoie en modération.')).toBeInTheDocument();
    expect(await screen.findByText('HP EliteBook')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getAllByText('185 000 FCFA')).toHaveLength(6);
    expect(screen.getByText('0 vue')).toBeInTheDocument();
    expect(screen.getByText('1 250 vues')).toBeInTheDocument();
    expect(document.querySelector('img.thumb-43')).toHaveAttribute('src', 'http://x/4x3/p.jpg');
  });

  it('onglets avec compteurs ; chaque onglet n’affiche que son statut', async () => {
    mock(LISTE);
    const user = userEvent.setup();
    setup();
    await screen.findByText('HP EliteBook');
    const tab = (n: RegExp) => screen.getByRole('tab', { name: n });
    expect(tab(/^Toutes/)).toHaveTextContent('Toutes6');
    expect(tab(/^Toutes/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/^En attente/)).toHaveTextContent('1');
    expect(tab(/^Actives/)).toHaveTextContent('2');
    expect(tab(/^Vendues/)).toHaveTextContent('1');
    expect(tab(/^Archivées/)).toHaveTextContent('1');
    expect(tab(/^Rejetées/)).toHaveTextContent('1');

    await user.click(tab(/^Actives/));
    expect(tab(/^Actives/)).toHaveAttribute('aria-selected', 'true');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    items.forEach((li) => expect(within(li).getByText('Active')).toHaveClass('badge', 'st-active'));

    await user.click(tab(/^Rejetées/));
    expect(screen.getByText('Souris')).toBeInTheDocument();
    expect(screen.getByText('Motif : Photos floues')).toBeInTheDocument();
    expect(screen.getByText('Rejetée')).toHaveClass('st-rejetee');
  });

  it('badges colorés par statut et actions : voir la fiche, modifier (sauf vendue)', async () => {
    mock(LISTE);
    setup();
    await screen.findByText('HP EliteBook');
    expect(screen.getByText('En attente', { selector: '.badge' })).toHaveClass('st-attente');
    expect(screen.getByText('Vendue', { selector: '.badge' })).toHaveClass('st-vendue');
    expect(screen.getByText('Archivée', { selector: '.badge' })).toHaveClass('st-archivee');
    const enAttente = screen.getByText('HP EliteBook').closest('li')!;
    expect(within(enAttente).getByRole('link', { name: 'Voir la fiche' })).toHaveAttribute(
      'href',
      '/annonce/annonce-a1-a1',
    );
    expect(within(enAttente).getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', '/modifier/a1');
    const vendue = screen.getByText('Annonce a4').closest('li')!;
    expect(within(vendue).queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
  });

  it('ouvre l’onglet donné dans l’adresse ; onglet vide', async () => {
    mock([annonce('a2', 'ACTIVE')]);
    setup(null, '?onglet=rejetees');
    expect(await screen.findByText('Aucune annonce « rejetées ».')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Rejetées/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('invite à déposer quand il n’y a aucune annonce, et signale une erreur avec Réessayer', async () => {
    const spy = mock([]);
    const view = setup({ bienvenue: true });
    expect(screen.getByText(/Numéro vérifié/)).toBeInTheDocument();
    expect(await screen.findByText(/pas encore d’annonce/)).toBeInTheDocument();
    view.unmount();
    spy.mockImplementation(async () => respond(500, { message: 'Oups' }));
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Oups');
    spy.mockImplementation(async () => respond(200, LISTE));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('HP EliteBook')).toBeInTheDocument();
  });
});

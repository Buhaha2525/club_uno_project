import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { CataloguePage } from './CataloguePage';

const CATS = [
  { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables', icone: 'laptop', ordre: 1 },
  { id: 'c2', nom: 'Téléphones et tablettes', slug: 'telephones-et-tablettes', icone: 'smartphone', ordre: 2 },
];
const card = (i: number) => ({
  id: `a${i}`,
  slug: `annonce-${i}`,
  titre: `Annonce ${i}`,
  prix: 185000,
  etat: i === 1 ? 'NEUF' : 'BON_ETAT',
  ville: 'Dakar',
  thumb: i === 2 ? null : `https://res.cloudinary.com/x/${i}.jpg`,
  publieeLe: new Date(Date.now() - 2.5 * 3600 * 1000).toISOString(),
});
const pageOf = (from: number, count: number, total: number, page = 1) => ({
  items: Array.from({ length: count }, (_, k) => card(from + k)),
  page,
  limit: 20,
  total,
  hasMore: from + count - 1 < total,
});

function Where() {
  const l = useLocation();
  return <p data-testid="url">{l.pathname + l.search}</p>;
}
const setup = (url = '/') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <CataloguePage />
                <Where />
              </>
            }
          />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

let annonces: (url: string) => Response | Promise<Response>;
let calls: string[];
beforeEach(() => {
  localStorage.clear();
  calls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
    const url = String(u);
    calls.push(url);
    if (url.endsWith('/categories')) return respond(200, CATS);
    if (url.includes('/annonces')) return annonces(url);
    return respond(200, {});
  });
});
afterEach(() => vi.restoreAllMocks());

describe('<CataloguePage />', () => {
  it('sans compte : bouton « Déposer » en haut, cartes complètes, « Charger plus » jusqu’à la fin', async () => {
    annonces = (url) => (url.includes('page=2') ? respond(200, pageOf(21, 5, 25, 2)) : respond(200, pageOf(1, 20, 25)));
    const user = userEvent.setup();
    setup();
    expect(screen.getByRole('link', { name: 'Déposer une annonce' })).toHaveAttribute('href', '/deposer');
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/connexion');
    expect(screen.getByLabelText('Chargement des annonces')).toBeInTheDocument();

    expect(await screen.findByText('Annonce 1')).toBeInTheDocument();
    expect(screen.getByText('25 annonces')).toBeInTheDocument();
    const first = screen.getByText('Annonce 1').closest('a')!;
    expect(first).toHaveAttribute('href', '/annonce/annonce-1-a1');
    expect(within(first).getByText('185 000 FCFA')).toBeInTheDocument();
    expect(within(first).getByText('Neuf')).toBeInTheDocument();
    expect(first.querySelector('.annonce-card-meta')).toHaveTextContent('Dakar · il y a 2 h');
    const imgs = document.querySelectorAll('.annonce-card img');
    expect(imgs[0]).toHaveAttribute('loading', 'eager'); // premières cartes : affichées tout de suite
    expect(imgs[10]).toHaveAttribute('loading', 'lazy');
    expect(document.querySelectorAll('.annonce-card-nophoto')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Charger plus d’annonces' }));
    expect(await screen.findByText('Annonce 25')).toBeInTheDocument();
    expect(document.querySelectorAll('.annonce-card')).toHaveLength(25);
    expect(screen.queryByRole('button', { name: 'Charger plus d’annonces' })).not.toBeInTheDocument();
  });

  it('connecté : l’icône mène à mon espace', async () => {
    saveSession(fakeSession());
    annonces = () => respond(200, pageOf(1, 1, 1));
    setup();
    expect(screen.getByRole('link', { name: 'Mon espace' })).toHaveAttribute('href', '/vendeur');
    await screen.findByText('Annonce 1');
  });

  it('catégorie et recherche passent dans l’adresse et rechargent la liste', async () => {
    annonces = () => respond(200, pageOf(1, 2, 2));
    const user = userEvent.setup();
    setup();
    await screen.findByText('Annonce 1');
    await user.click(await screen.findByRole('button', { name: 'Téléphones et tablettes' }));
    expect(screen.getByTestId('url')).toHaveTextContent('/?categorie=telephones-et-tablettes');
    expect(screen.getByRole('button', { name: 'Téléphones et tablettes' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(calls.some((c) => c.includes('categorie=telephones-et-tablettes'))).toBe(true));

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une annonce' }), ' iphone 12 {Enter}');
    expect(screen.getByTestId('url')).toHaveTextContent('/?categorie=telephones-et-tablettes&q=iphone+12');
    await waitFor(() => expect(calls.some((c) => c.includes('q=iphone+12'))).toBe(true));
    expect(screen.getByRole('heading', { name: 'Résultats' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tout' }));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/\?q=iphone\+12$/);
  });

  it('aucun résultat : propose de tout revoir ; catalogue vide : propose de déposer', async () => {
    annonces = () => respond(200, pageOf(1, 0, 0));
    const user = userEvent.setup();
    setup('/?q=macbook%20m3');
    expect(await screen.findByText('Aucune annonce ne correspond à votre recherche.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('macbook m3');
    expect(screen.getByText('Essayez d’élargir la zone ou la fourchette de prix.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/$/);
    expect(await screen.findByText('Aucune annonce en ligne pour le moment.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Déposer la première annonce' })).toBeInTheDocument();
  });

  it('réseau coupé : message et nouvel essai ; échec du « Charger plus » sans perdre la liste', async () => {
    let fail = true;
    annonces = (url) => {
      if (fail) throw new TypeError('offline');
      return url.includes('page=2') ? respond(200, pageOf(21, 1, 21, 2)) : respond(200, pageOf(1, 20, 21));
    };
    const user = userEvent.setup();
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les annonces');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Annonce 20')).toBeInTheDocument();

    fail = true;
    await user.click(screen.getByRole('button', { name: 'Charger plus d’annonces' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les annonces');
    expect(screen.getByText('Annonce 1')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Annonce 21')).toBeInTheDocument();
  });

  it('US-11 : lien partagé → mêmes filtres ; chips supprimables, « Tout effacer », panneau des filtres', async () => {
    annonces = () => respond(200, pageOf(1, 2, 2));
    const user = userEvent.setup();
    setup('/?categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&prixMax=150000&ville=Dakar');
    await screen.findByText('Annonce 1');
    expect(calls.find((c) => c.includes('/annonces?'))).toMatch(
      /page=1&limit=20&categorie=telephones-et-tablettes&etat=occasion&prixMin=50000&prixMax=150000&ville=Dakar$/,
    );
    expect(screen.getByRole('button', { name: 'Filtres, 4 actifs' })).toBeInTheDocument();
    const chips = within(screen.getByRole('list', { name: 'Filtres actifs' }));
    expect(await chips.findByRole('button', { name: 'Retirer le filtre Téléphones et tablettes' })).toBeInTheDocument();
    expect(chips.getByRole('button', { name: 'Retirer le filtre 50 000 – 150 000 FCFA' })).toBeInTheDocument();

    await user.click(chips.getByRole('button', { name: 'Retirer le filtre Occasion' }));
    expect(screen.getByTestId('url')).toHaveTextContent(
      '/?categorie=telephones-et-tablettes&prixMin=50000&prixMax=150000&ville=Dakar',
    );
    await user.click(chips.getByRole('button', { name: 'Retirer le filtre 50 000 – 150 000 FCFA' }));
    expect(screen.getByTestId('url')).toHaveTextContent('/?categorie=telephones-et-tablettes&ville=Dakar');

    await user.click(screen.getByRole('button', { name: /^Filtres/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filtres' });
    expect(within(dialog).getByLabelText('Ville ou région')).toHaveValue('Dakar');
    await user.click(within(dialog).getByRole('radio', { name: 'Neuf' }));
    await user.click(within(dialog).getByRole('button', { name: /Voir les/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('url')).toHaveTextContent('/?categorie=telephones-et-tablettes&etat=neuf&ville=Dakar');

    await user.click(screen.getByRole('button', { name: 'Tout effacer' }));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/$/);
    expect(screen.queryByRole('list', { name: 'Filtres actifs' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filtres' })).toBeInTheDocument();
  });

  it('US-13 : liste « Trier » à côté de Filtres ; tri dans l’adresse, combiné aux filtres, gardé par « Tout effacer »', async () => {
    annonces = () => respond(200, pageOf(1, 2, 2));
    const user = userEvent.setup();
    setup('/?ville=Dakar&q=hp');
    await screen.findByText('Annonce 1');
    const tri = screen.getByRole('combobox', { name: 'Trier les annonces' });
    expect(tri).toHaveValue('recent');
    expect(
      within(tri)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Plus récent', 'Prix croissant', 'Prix décroissant']);
    await user.selectOptions(tri, 'prix_asc');
    expect(screen.getByTestId('url')).toHaveTextContent('/?ville=Dakar&q=hp&sort=prix_asc');
    await waitFor(() => expect(calls.at(-1)).toMatch(/limit=20&ville=Dakar&q=hp&sort=prix_asc$/));
    expect(screen.queryByRole('button', { name: /Retirer le filtre Prix/ })).not.toBeInTheDocument(); // le tri n'est pas une chip

    await user.click(screen.getByRole('button', { name: 'Tout effacer' }));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/\?sort=prix_asc$/);
    expect(screen.getByRole('combobox', { name: 'Trier les annonces' })).toHaveValue('prix_asc');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trier les annonces' }), 'recent');
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/$/);
  });
});

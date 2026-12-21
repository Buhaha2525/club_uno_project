import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../auth/AuthContext';
import { saveSession } from '../../lib/session';
import { fakeSession, respond } from '../../test-utils';
import { AdminPage } from './AdminPage';

const heuresAvant = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const annonce = (id: string, titre: string, h: number, o: object = {}) => ({
  id,
  slug: `s-${id}`,
  titre,
  description: 'Très bon état.\nChargeur fourni.',
  prix: 185000,
  negociable: true,
  etat: 'TRES_BON_ETAT',
  ville: 'Dakar',
  quartier: 'Plateau',
  marque: 'HP',
  anneeAchat: 2022,
  statut: 'EN_ATTENTE',
  motifRejet: null,
  vues: 0,
  createdAt: heuresAvant(h),
  enAttenteDepuis: heuresAvant(h),
  categorie: { nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
  vendeur: { id: 'v1', prenom: 'Moussa', nom: 'Diop', ville: 'Thiès', statut: 'ACTIF', membreDepuis: '2026-03-01' },
  photos: [
    { url: `http://x/${id}-1.jpg`, thumb: `http://x/t-${id}-1.jpg`, large: `http://x/l-${id}-1.jpg`, principale: true },
    {
      url: `http://x/${id}-2.jpg`,
      thumb: `http://x/t-${id}-2.jpg`,
      large: `http://x/l-${id}-2.jpg`,
      principale: false,
    },
  ],
  ...o,
});
const FILE = [annonce('a1', 'HP EliteBook', 5), annonce('a2', 'Dell Latitude', 3), annonce('a3', 'iPhone 11', 1)];
const STATS = {
  vendeurs: { total: 42, actifs: 40, enAttenteVerification: 1, suspendus: 1 },
  annonces: { enAttente: 3, actives: 25, vendues: 4, archivees: 2, rejetees: 6, vuesTotal: 1250 },
};

let posts: Array<{ url: string; body: unknown }>;
let decision: (url: string) => Response;
beforeEach(() => {
  localStorage.clear();
  saveSession(fakeSession('ADMIN'));
  posts = [];
  decision = (url) =>
    respond(
      200,
      url.endsWith('/valider')
        ? { id: 'x', statut: 'ACTIVE', message: 'Annonce validée : elle est en ligne.' }
        : { id: 'x', statut: 'REJETEE', message: 'Annonce rejetée : le vendeur verra le motif.' },
    );
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === 'POST') {
      posts.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
      return decision(url);
    }
    if (url.includes('/admin/stats')) return respond(200, STATS);
    if (url.includes('/admin/annonces')) {
      const statut = new URL(url).searchParams.get('statut');
      return respond(200, {
        items: statut === 'EN_ATTENTE' ? FILE : [annonce('z', 'Écran Samsung', 50, { statut })],
        total: statut === 'EN_ATTENTE' ? 3 : 1,
        page: 1,
        limit: 50,
      });
    }
    return respond(200, {});
  });
});
afterEach(() => vi.restoreAllMocks());

const setup = (path = '/admin') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/admin/*" element={<AdminPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
const ligne = (titre: string) => screen.getByRole('button', { name: titre }).closest('tr')!;

describe('<AdminPage /> — modération (US-20)', () => {
  it('menu avec compteur, 4 compteurs, file des plus anciennes aux plus récentes', async () => {
    setup();
    expect(await screen.findByRole('button', { name: 'HP EliteBook' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Back-office' });
    expect(within(nav).getByRole('link', { name: /Modération/ })).toHaveTextContent('Modération3');
    for (const l of ['Annonces', 'Vendeurs', 'Catégories', 'Journal'])
      expect(within(nav).getByRole('link', { name: l })).toBeInTheDocument();
    const stat = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling;
    expect(stat('En attente')).toHaveTextContent('3');
    expect(stat('Actives')).toHaveTextContent('25');
    expect(stat('Vendeurs inscrits')).toHaveTextContent('42');
    expect(stat('Vues totales')).toHaveTextContent('1 250');
    const titres = screen
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('button')[0].textContent);
    expect(titres).toEqual(['HP EliteBook', 'Dell Latitude', 'iPhone 11']);
    const r = ligne('HP EliteBook');
    expect(r).toHaveTextContent('Ordinateurs portables');
    expect(r).toHaveTextContent('185 000 FCFA');
    expect(r).toHaveTextContent('Moussa Diop');
    expect(r).toHaveTextContent('il y a 5 h');
    expect(within(r).getByRole('button', { name: 'Valider « HP EliteBook »' })).toHaveClass('btn-valider');
    expect(within(r).getByRole('button', { name: 'Rejeter « HP EliteBook »' })).toHaveClass('btn-rejeter');
  });

  it('valider en 1 clic : l’annonce quitte la file, compteurs à jour, message', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Valider « HP EliteBook »' }));
    expect(posts).toEqual([{ url: expect.stringMatching(/\/admin\/annonces\/a1\/valider$/), body: null }]);
    expect(await screen.findByRole('status')).toHaveTextContent('Annonce validée : elle est en ligne.');
    expect(screen.queryByRole('button', { name: 'HP EliteBook' })).not.toBeInTheDocument();
    expect(screen.getByText('En attente', { selector: 'dt' }).nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Actives', { selector: 'dt' }).nextElementSibling).toHaveTextContent('26');
  });

  it('rejeter : motif obligatoire, précision facultative (obligatoire pour « Autre »)', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Rejeter « Dell Latitude »' }));
    const dialog = screen.getByRole('dialog', { name: 'Rejeter « Dell Latitude »' });
    const confirmer = within(dialog).getByRole('button', { name: 'Rejeter l’annonce' });
    expect(confirmer).toBeDisabled();
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual([
      'Photos floues ou absentes',
      'Prix incohérent',
      'Produit interdit ou contrefait',
      'Description insuffisante',
      'Doublon',
      'Autre',
    ]);
    await user.click(within(dialog).getByRole('radio', { name: 'Autre' }));
    expect(confirmer).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Prix incohérent' }));
    await user.type(within(dialog).getByRole('textbox'), 'trop bas pour un i7');
    expect(dialog).toHaveTextContent('Message au vendeur : « Prix incohérent : trop bas pour un i7 »');
    await user.click(confirmer);
    expect(posts[0]).toEqual({
      url: expect.stringMatching(/\/admin\/annonces\/a2\/rejeter$/),
      body: { motif: 'Prix incohérent : trop bas pour un i7' },
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Annonce rejetée');
    expect(screen.queryByRole('button', { name: 'Dell Latitude' })).not.toBeInTheDocument();
  });

  it('Échap ou Annuler ferme la fenêtre de rejet sans rien envoyer', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Rejeter « HP EliteBook »' }));
    expect(screen.getByRole('radio', { name: 'Photos floues ou absentes' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rejeter « HP EliteBook »' }));
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('clic sur une ligne → aperçu complet ; après une décision, l’annonce suivante s’affiche', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'HP EliteBook' }));
    let panel = screen.getByRole('dialog', { name: 'HP EliteBook' });
    expect(panel).toHaveTextContent('Annonce 1 / 3');
    expect(panel).toHaveTextContent('Très bon état · Ordinateurs portables · Dakar, Plateau · HP · acheté en 2022');
    expect(panel).toHaveTextContent('Chargeur fourni.');
    expect(within(panel).getByRole('img', { name: 'Photo 1 sur 2' })).toHaveAttribute('src', 'http://x/l-a1-1.jpg');
    await user.click(within(panel).getByRole('button', { name: 'Voir la photo 2' }));
    expect(within(panel).getByRole('img', { name: 'Photo 2 sur 2' })).toHaveAttribute('src', 'http://x/l-a1-2.jpg');

    await user.click(within(panel).getByRole('button', { name: 'Valider' }));
    panel = await screen.findByRole('dialog', { name: 'Dell Latitude' });
    expect(panel).toHaveTextContent('Annonce 1 / 2');
    expect(within(panel).getByRole('img', { name: 'Photo 1 sur 2' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Rejeter' }));
    const dialog = screen.getByRole('dialog', { name: 'Rejeter « Dell Latitude »' });
    await user.click(within(dialog).getByRole('radio', { name: 'Doublon' }));
    await user.click(within(dialog).getByRole('button', { name: 'Rejeter l’annonce' }));
    expect(await screen.findByRole('dialog', { name: 'iPhone 11' })).toHaveTextContent('Annonce 1 / 1');
  });

  it('annonce déjà traitée par un autre admin (409) : elle quitte la file avec le message', async () => {
    decision = () =>
      respond(409, { code: 'ANNONCE_DEJA_MODEREE', message: 'Cette annonce a déjà été traitée (statut : Active).' });
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Valider « iPhone 11 »' }));
    expect(await screen.findByRole('status')).toHaveTextContent('déjà été traitée');
    expect(screen.queryByRole('button', { name: 'iPhone 11' })).not.toBeInTheDocument();
  });

  it('erreur réseau sur un rejet : message dans la fenêtre, qui reste ouverte', async () => {
    decision = () => respond(500, { message: 'Erreur du serveur' });
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Rejeter « HP EliteBook »' }));
    await user.click(screen.getByRole('radio', { name: 'Doublon' }));
    await user.click(screen.getByRole('button', { name: 'Rejeter l’annonce' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Erreur du serveur');
    expect(screen.getByRole('button', { name: 'HP EliteBook' })).toBeInTheDocument();
  });

  it('file vide', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (u) =>
      String(u).includes('/admin/stats')
        ? respond(200, STATS)
        : respond(200, { items: [], total: 0, page: 1, limit: 50 }),
    );
    setup();
    expect(await screen.findByText('Aucune annonce en attente. Tout est à jour ✓')).toBeInTheDocument();
  });
});

describe('<AdminPage /> — autres écrans', () => {
  it('Annonces : consultation par statut', async () => {
    const user = userEvent.setup();
    setup('/admin/annonces');
    expect(await screen.findByRole('button', { name: 'Écran Samsung' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Statut'), 'REJETEE');
    await waitFor(() =>
      expect(vi.mocked(globalThis.fetch).mock.calls.some(([u]) => String(u).includes('statut=REJETEE'))).toBe(true),
    );
    expect(await screen.findByText('Rejetée', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Valider/ })).not.toBeInTheDocument();
  });

  it('Vendeurs, Catégories, Journal : annoncés pour leur carte', async () => {
    setup('/admin/journal');
    expect(screen.getByRole('heading', { name: 'Journal' })).toBeInTheDocument();
    expect(screen.getByText('Cet écran arrive avec la carte US-23.')).toBeInTheDocument();
  });
});

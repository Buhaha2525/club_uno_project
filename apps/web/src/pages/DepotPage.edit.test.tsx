import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { clearDraft, loadDraft } from '../lib/draft';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { DepotPage } from './DepotPage';

const CATEGORIES = [
  { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables', icone: 'laptop', ordre: 1 },
];
const DETAIL = {
  id: 'a1',
  slug: 'hp-a1',
  titre: 'HP EliteBook 840 G6',
  categorie: { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
  etat: 'BON_ETAT',
  description: 'Très bon PC portable, batterie neuve, chargeur d’origine fourni, aucune rayure sur l’écran.',
  prix: 185000,
  negociable: false,
  ville: 'Dakar',
  quartier: 'Médina',
  telephone: '771234567',
  whatsapp: null,
  marque: null,
  anneeAchat: null,
  couleur: null,
  reference: null,
  statut: 'REJETEE',
  motifRejet: 'Photos floues',
  photos: [{ publicId: 'p/1', url: 'http://x/1.jpg', thumb: 'http://x/t1.jpg', position: 0, principale: true }],
};

function Where() {
  const { pathname, state } = useLocation();
  return (
    <p>
      page {pathname} {JSON.stringify(state)}
    </p>
  );
}

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/modifier/a1']}>
      <AuthProvider>
        <Routes>
          <Route path="/modifier/:id" element={<DepotPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

let patch: unknown;
const mock = (detail: object | null, patchStatus = 200) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.endsWith('/categories')) return respond(200, CATEGORIES);
    if (u.endsWith('/vendeur/annonces/a1')) return detail ? respond(200, detail) : respond(404, { message: 'x' });
    if (u.endsWith('/annonces/a1') && init?.method === 'PATCH') {
      patch = JSON.parse(String(init.body));
      return respond(patchStatus, patchStatus === 200 ? DETAIL : { message: 'Erreur' });
    }
    return respond(200, {});
  });

beforeEach(async () => {
  localStorage.clear();
  await clearDraft();
  saveSession(fakeSession());
  patch = undefined;
});
afterEach(() => vi.restoreAllMocks());

describe('<DepotPage /> — modification (/modifier/:id, US-17)', () => {
  it('pré-remplit le formulaire, rappelle la modération et le motif du refus', async () => {
    mock(DETAIL);
    const user = userEvent.setup();
    setup();
    expect(await screen.findByLabelText(/Titre de l’annonce/)).toHaveValue('HP EliteBook 840 G6');
    expect(screen.getByText('Modifier l’annonce')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Toute modification renvoie l’annonce en modération');
    expect(screen.getByText('Motif du refus : Photos floues')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bon état' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('link', { name: 'Annuler' })).toHaveAttribute('href', '/vendeur');

    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(screen.getByText(/1\/6 photos/)).toBeInTheDocument();
    expect(document.querySelector('img[src="http://x/t1.jpg"]')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(screen.getByRole('textbox', { name: /^Prix \*/ })).toHaveValue('185 000');
    expect(screen.getByLabelText(/^Téléphone/)).toHaveValue('77 123 45 67');
  });

  it('« Enregistrer » envoie PATCH sans renvoyer la photo, puis revient à mes annonces', async () => {
    mock(DETAIL);
    const user = userEvent.setup();
    setup();
    const titre = await screen.findByLabelText(/Titre de l’annonce/);
    await user.clear(titre);
    await user.type(titre, 'HP EliteBook 840 G6 – photos refaites');
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByText(/page \/vendeur/)).toHaveTextContent('Modifications enregistrées ✓');
    expect(patch).toMatchObject({
      titre: 'HP EliteBook 840 G6 – photos refaites',
      photos: [{ publicId: 'p/1', principale: true }],
      whatsapp: null,
    });
    expect(await loadDraft()).toBeNull(); // la modification ne touche pas au brouillon de dépôt
  });

  it('erreur à l’enregistrement : le formulaire reste ouvert avec le message', async () => {
    mock(DETAIL, 409);
    const user = userEvent.setup();
    setup();
    await screen.findByLabelText(/Titre de l’annonce/);
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette annonce est vendue');
    expect(screen.getByRole('button', { name: 'Enregistrer les modifications' })).toBeEnabled();
  });

  it('annonce introuvable ou vendue : message et retour à mes annonces', async () => {
    const spy = mock(null);
    const view = setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Annonce introuvable.');
    expect(screen.getByRole('link', { name: 'Retour à mes annonces' })).toHaveAttribute('href', '/vendeur');
    view.unmount();
    spy.mockRestore();
    mock({ ...DETAIL, statut: 'VENDUE' });
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('vendue : elle ne peut plus être modifiée');
  });
});

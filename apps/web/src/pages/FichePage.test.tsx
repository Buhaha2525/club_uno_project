import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { respond } from '../test-utils';
import { FichePage } from './FichePage';

const ID = '3f9a2c10-1d2a-4b6f-9c0d-123456789abc';
const annonce = (o: object = {}) => ({
  id: ID,
  slug: 'hp-elitebook-840-g6-3f9a2c',
  titre: 'HP EliteBook 840 G6',
  prix: 185000,
  negociable: true,
  etat: 'TRES_BON_ETAT',
  categorie: { nom: 'Ordinateurs portables', slug: 'ordinateurs-portables' },
  ville: 'Dakar',
  quartier: 'Plateau',
  description: 'Très bon état.\nBatterie 4 h.',
  marque: 'HP',
  anneeAchat: 2022,
  couleur: null,
  reference: null,
  statut: 'ACTIVE',
  publieeLe: new Date(Date.now() - 2.5 * 3600 * 1000).toISOString(),
  photos: [
    { url: 'https://x/1.jpg', thumb: 't1', principale: true },
    { url: 'https://x/2.jpg', thumb: 't2', principale: false },
    { url: 'https://x/3.jpg', thumb: 't3', principale: false },
  ],
  vendeur: { prenom: 'Moussa', ville: 'Thiès', membreDepuis: '2025-03-15T10:00:00Z', annoncesActives: 2 },
  apercu: false,
  ...o,
});

function Where() {
  const l = useLocation();
  return <p data-testid="url">{l.pathname + l.search}</p>;
}
const setup = (ref = `hp-elitebook-840-g6-3f9a2c-${ID}`) =>
  render(
    <MemoryRouter initialEntries={[`/annonce/${ref}`]}>
      <AuthProvider>
        <Routes>
          <Route
            path="/annonce/:ref"
            element={
              <>
                <FichePage />
                <Where />
              </>
            }
          />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

let reply: () => Response | Promise<Response>;
let calls: string[];
beforeEach(() => {
  localStorage.clear();
  calls = [];
  document.title = 'SecondTech Sn';
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
    calls.push(String(u));
    return reply();
  });
});
afterEach(() => vi.restoreAllMocks());

describe('<FichePage />', () => {
  it('fiche complète sans compte : infos, description, caractéristiques, vendeur, contact ; titre de l’onglet', async () => {
    reply = () => respond(200, annonce());
    setup();
    expect(screen.getByLabelText('Chargement de l’annonce')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'HP EliteBook 840 G6' })).toBeInTheDocument();
    expect(calls[0]).toMatch(new RegExp(`/annonces/${ID}$`));
    expect(document.title).toBe('HP EliteBook 840 G6 – 185 000 FCFA | SecondTech Sn');
    expect(screen.getByText('185 000 FCFA')).toBeInTheDocument();
    expect(screen.getByText('Négociable')).toBeInTheDocument();
    expect(screen.getByText('Très bon état')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ordinateurs portables' })).toHaveAttribute(
      'href',
      '/?categorie=ordinateurs-portables',
    );
    expect(screen.getByText('Dakar · Plateau')).toBeInTheDocument();
    expect(screen.getByText(/Publiée il y a 2 h/)).toBeInTheDocument();
    expect(screen.getByText(/Très bon état\.\s+Batterie 4 h\./)).toHaveClass('fiche-description');
    const carac = within(screen.getByRole('region', { name: 'Caractéristiques' }));
    expect(carac.getByText('Marque').nextSibling).toHaveTextContent('HP');
    expect(carac.getByText('Année d’achat').nextSibling).toHaveTextContent('2022');
    expect(carac.queryByText('Couleur')).not.toBeInTheDocument(); // non renseignée
    const vendeur = within(screen.getByRole('region', { name: 'Vendeur' }));
    expect(vendeur.getByText('M')).toHaveClass('avatar');
    expect(vendeur.getByText('Moussa')).toBeInTheDocument();
    expect(vendeur.getByText('Thiès · Membre depuis mars 2025')).toBeInTheDocument();
    expect(vendeur.getByText('2 annonces en ligne')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'WhatsApp' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Appeler' })).toBeInTheDocument();
    // Aucun numéro ni lien de contact dans la page avant le clic (US-15)
    expect(document.body.innerHTML).not.toMatch(/\+221|tel:|wa\.me/);
  });

  it('galerie : compteur 1/3, défilement au doigt, flèches, plein écran fermé par Échap', async () => {
    reply = () => respond(200, annonce());
    const user = userEvent.setup();
    setup();
    await screen.findByRole('heading', { level: 1 });
    const region = screen.getByRole('region', { name: 'Photos de HP EliteBook 840 G6' });
    expect(within(region).getByText('1/3')).toBeInTheDocument();
    const track = region.querySelector('.gallery-track') as HTMLDivElement;
    Object.defineProperty(track, 'clientWidth', { value: 360, configurable: true });
    track.scrollTo = vi.fn();
    track.scrollLeft = 720; // le doigt a fait glisser jusqu'à la 3e photo
    fireEvent.scroll(track);
    expect(within(region).getByText('3/3')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Photo suivante' }));
    expect(within(region).getByText('1/3')).toBeInTheDocument(); // on revient au début
    expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
    await user.click(within(region).getByRole('button', { name: 'Photo précédente' }));
    expect(within(region).getByText('3/3')).toBeInTheDocument();

    await user.click(within(region).getByRole('button', { name: 'Photo 1 sur 3, afficher en plein écran' }));
    const dialog = screen.getByRole('dialog', { name: 'Photos de HP EliteBook 840 G6, plein écran' });
    expect(within(dialog).getByRole('button', { name: 'Fermer le plein écran' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('annonce vendue : bandeau VENDU, prix barré, plus de contact, même adresse', async () => {
    reply = () => respond(200, annonce({ statut: 'VENDUE' }));
    setup();
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('.sold-band')).toHaveTextContent('VENDU');
    expect(screen.getByText('185 000 FCFA').tagName).toBe('S');
    expect(screen.getByText('Vendu')).toBeInTheDocument();
    expect(screen.queryByText('Négociable')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).not.toBeInTheDocument();
    expect(screen.getByText(/Ce produit n’est plus disponible/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir des annonces similaires' })).toHaveAttribute(
      'href',
      '/?categorie=ordinateurs-portables',
    );
    expect(screen.getByTestId('url')).toHaveTextContent(`/annonce/hp-elitebook-840-g6-3f9a2c-${ID}`);
  });

  it('aperçu du vendeur (annonce en attente) : bandeau d’explication, pas de barre de contact', async () => {
    reply = () => respond(200, annonce({ statut: 'EN_ATTENTE', apercu: true, publieeLe: null }));
    setup();
    expect(await screen.findByRole('status')).toHaveTextContent('Aperçu : cette annonce attend la validation');
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Publiée/)).not.toBeInTheDocument();
  });

  it('annonce introuvable (404 ou adresse sans identifiant)', async () => {
    reply = () => respond(404, { code: 'ANNONCE_NOT_FOUND', message: 'Annonce introuvable.' });
    const view = setup();
    expect(await screen.findByRole('heading', { name: 'Annonce introuvable' })).toBeInTheDocument();
    expect(document.title).toBe('Annonce introuvable | SecondTech Sn');
    expect(screen.getByRole('link', { name: 'Voir les annonces' })).toHaveAttribute('href', '/');
    view.unmount();
    calls = [];
    setup('hp-elitebook-840-g6');
    expect(screen.getByRole('heading', { name: 'Annonce introuvable' })).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('titre modifié depuis le partage : l’ancienne adresse redirige vers la nouvelle', async () => {
    reply = () => respond(200, annonce({ slug: 'hp-elitebook-850-g7-3f9a2c' }));
    setup(`ancien-titre-${ID}`);
    await waitFor(() =>
      expect(screen.getByTestId('url')).toHaveTextContent(`/annonce/hp-elitebook-850-g7-3f9a2c-${ID}`),
    );
  });

  it('réseau coupé : message et nouvel essai', async () => {
    let fail = true;
    reply = () => {
      if (fail) throw new TypeError('offline');
      return respond(200, annonce());
    };
    const user = userEvent.setup();
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger l’annonce');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('partager : feuille de partage du téléphone, sinon lien copié', async () => {
    reply = () => respond(200, annonce());
    const user = userEvent.setup();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    setup();
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: 'Partager l’annonce' }));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'HP EliteBook 840 G6', text: 'HP EliteBook 840 G6 – 185 000 FCFA' }),
    );
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Partager l’annonce' }));
    expect(writeText).toHaveBeenCalled();
    expect(await screen.findByText('Lien copié')).toBeInTheDocument();
  });
});

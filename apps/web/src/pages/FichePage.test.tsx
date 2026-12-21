import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { respond } from '../test-utils';
import * as contactLib from '../lib/contact';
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
let contactReply: (canal: string) => Response | Promise<Response>;
let calls: string[];
let bodies: unknown[];
beforeEach(() => {
  localStorage.clear();
  calls = [];
  bodies = [];
  document.title = 'SecondTech Sn';
  contactReply = (canal) =>
    respond(200, { url: canal === 'appel' ? 'tel:+221771112233' : 'https://wa.me/221771112233?text=Bonjour' });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u, init) => {
    calls.push(String(u));
    if (String(u).endsWith('/contact')) {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      return contactReply(body.canal);
    }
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
    await waitFor(() => expect(document.title).toBe('HP EliteBook 840 G6 – 185 000 FCFA | SecondTech Sn'));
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
    expect(screen.getByRole('button', { name: 'Contacter sur WhatsApp' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Appeler' })).toBeEnabled();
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
    expect(screen.queryByRole('button', { name: 'Contacter sur WhatsApp' })).not.toBeInTheDocument();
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
    expect(await screen.findByRole('status')).toHaveTextContent('Aperçu — statut : En attente');
    expect(screen.queryByRole('button', { name: 'Contacter sur WhatsApp' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Publiée/)).not.toBeInTheDocument();
  });

  it('annonce introuvable (404 ou adresse sans identifiant)', async () => {
    reply = () => respond(404, { code: 'ANNONCE_NOT_FOUND', message: 'Annonce introuvable.' });
    const view = setup();
    expect(await screen.findByRole('heading', { name: 'Annonce introuvable' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Annonce introuvable | SecondTech Sn'));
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
    expect(share).toHaveBeenCalledWith({
      title: 'HP EliteBook 840 G6',
      text: 'HP EliteBook 840 G6 – 185 000 FCFA',
      url: `http://localhost:3000/partage/annonce/${ID}`, // lien avec aperçu (US-16)
    });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Partager l’annonce' }));
    expect(writeText).toHaveBeenCalledWith(`http://localhost:3000/partage/annonce/${ID}`);
    expect(await screen.findByText('Lien copié')).toBeInTheDocument();
  });

  describe('US-15 · contact', () => {
    it('sans compte : WhatsApp puis Appeler ouvrent le lien reçu après le clic, numéro absent avant', async () => {
      reply = () => respond(200, annonce());
      const ouvrir = vi.spyOn(contactLib, 'ouvrir').mockImplementation(() => undefined);
      const user = userEvent.setup();
      setup();
      await screen.findByRole('heading', { level: 1 });
      expect(document.body.innerHTML).not.toMatch(/771112233|wa\.me|tel:/);
      await user.click(screen.getByRole('button', { name: 'Contacter sur WhatsApp' }));
      await waitFor(() => expect(ouvrir).toHaveBeenCalledWith('https://wa.me/221771112233?text=Bonjour'));
      expect(calls.at(-1)).toMatch(new RegExp(`/annonces/${ID}/contact$`));
      expect(bodies).toEqual([{ canal: 'whatsapp' }]);
      await user.click(screen.getByRole('button', { name: 'Appeler' }));
      await waitFor(() => expect(ouvrir).toHaveBeenLastCalledWith('tel:+221771112233'));
      expect(bodies.at(-1)).toEqual({ canal: 'appel' });
      expect(document.body.innerHTML).not.toMatch(/771112233/); // le numéro ne s'affiche jamais
    });

    it('pendant la demande : boutons bloqués, « Ouverture… »', async () => {
      reply = () => respond(200, annonce());
      let finir: () => void = () => undefined;
      contactReply = () => new Promise((r) => (finir = () => r(respond(200, { url: 'tel:+221771112233' }))));
      vi.spyOn(contactLib, 'ouvrir').mockImplementation(() => undefined);
      const user = userEvent.setup();
      setup();
      await screen.findByRole('heading', { level: 1 });
      await user.click(screen.getByRole('button', { name: 'Appeler' }));
      expect(screen.getByRole('button', { name: 'Ouverture…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Contacter sur WhatsApp' })).toBeDisabled();
      finir();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Appeler' })).toBeEnabled());
    });

    it('trop de demandes (429) ou réseau coupé : message clair, on peut réessayer', async () => {
      reply = () => respond(200, annonce());
      contactReply = () =>
        respond(429, { code: 'TOO_MANY_REQUESTS', message: 'Trop de demandes. Réessayez dans une minute.' });
      const ouvrir = vi.spyOn(contactLib, 'ouvrir').mockImplementation(() => undefined);
      const user = userEvent.setup();
      setup();
      await screen.findByRole('heading', { level: 1 });
      await user.click(screen.getByRole('button', { name: 'Contacter sur WhatsApp' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Trop de demandes. Réessayez dans une minute.');
      contactReply = () => {
        throw new TypeError('offline');
      };
      await user.click(screen.getByRole('button', { name: 'Appeler' }));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Connexion impossible'));
      expect(ouvrir).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Appeler' })).toBeEnabled();
    });

    it('vendue entre-temps (409) : la fiche passe en « Vendu » ; retirée (404) : introuvable', async () => {
      reply = () => respond(200, annonce());
      contactReply = () => respond(409, { code: 'ANNONCE_INDISPONIBLE', message: 'Ce produit n’est plus disponible.' });
      const user = userEvent.setup();
      const view = setup();
      await screen.findByRole('heading', { level: 1 });
      await user.click(screen.getByRole('button', { name: 'Appeler' }));
      expect(await screen.findByText(/Ce produit n’est plus disponible/)).toBeInTheDocument();
      expect(document.querySelector('.sold-band')).toHaveTextContent('VENDU');
      view.unmount();
      contactReply = () => respond(404, { code: 'ANNONCE_NOT_FOUND', message: 'Annonce introuvable.' });
      setup();
      await screen.findByRole('heading', { level: 1 });
      await user.click(screen.getByRole('button', { name: 'Appeler' }));
      expect(await screen.findByRole('heading', { name: 'Annonce introuvable' })).toBeInTheDocument();
    });
  });
});

describe('<FichePage /> — vues (US-19)', () => {
  const vues = () => calls.filter((u) => u.endsWith('/vue'));

  it('fiche en ligne : une vue envoyée, avec l’identifiant anonyme du navigateur, même si l’adresse est corrigée', async () => {
    reply = () => respond(200, annonce());
    setup(`ancien-titre-${ID}`); // adresse d'avant un changement de titre : la page passe à l'adresse à jour
    await screen.findByRole('heading', { level: 1, name: 'HP EliteBook 840 G6' });
    await waitFor(() => expect(vues()).toHaveLength(1));
    expect(vues()[0]).toMatch(new RegExp(`/annonces/${ID}/vue$`));
    const post = (globalThis.fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.find(([u]) =>
      String(u).endsWith('/vue'),
    )!;
    expect(post[1]).toMatchObject({ method: 'POST', keepalive: true });
    expect(JSON.parse(String(post[1].body)).visiteur).toBe(localStorage.getItem('secondtech.visiteur'));
  });

  it('aperçu du vendeur ou annonce vendue : aucune vue envoyée', async () => {
    reply = () => respond(200, annonce({ statut: 'EN_ATTENTE', apercu: true }));
    const view = setup();
    await screen.findByRole('heading', { level: 1 });
    view.unmount();
    reply = () => respond(200, annonce({ statut: 'VENDUE' }));
    setup();
    await screen.findByRole('heading', { level: 1 });
    await new Promise((r) => setTimeout(r, 20));
    expect(vues()).toHaveLength(0);
  });

  it('l’échec de l’envoi de la vue ne gêne pas la fiche', async () => {
    reply = () => respond(200, annonce());
    vi.mocked(globalThis.fetch).mockImplementation(async (u) =>
      String(u).endsWith('/vue') ? Promise.reject(new TypeError('réseau')) : reply(),
    );
    setup();
    expect(await screen.findByRole('heading', { level: 1, name: 'HP EliteBook 840 G6' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

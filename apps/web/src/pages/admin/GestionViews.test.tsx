import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { respond } from '../../test-utils';
import { CategoriesView } from './CategoriesView';
import { VendeursView } from './VendeursView';

type Appel = { method: string; url: string; body: unknown };
let appels: Appel[];
afterEach(() => vi.restoreAllMocks());

/** Faux serveur : routes → réponses ; enregistre les appels. */
function serveur(routes: (a: Appel) => Response | undefined) {
  appels = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (u, init) => {
    const a = {
      method: init?.method ?? 'GET',
      url: String(u),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    };
    appels.push(a);
    return routes(a) ?? respond(200, {});
  });
}
const ecrits = () => appels.filter((a) => a.method !== 'GET');

describe('<CategoriesView /> (US-22)', () => {
  let cats: Array<Record<string, unknown>>;
  beforeEach(() => {
    cats = [
      {
        id: 'c1',
        nom: 'Ordinateurs portables',
        slug: 'ordinateurs-portables',
        icone: 'laptop',
        ordre: 1,
        actif: true,
        annonces: 12,
        actives: 9,
      },
      {
        id: 'c2',
        nom: 'Téléphones et tablettes',
        slug: 'telephones-et-tablettes',
        icone: 'smartphone',
        ordre: 2,
        actif: true,
        annonces: 0,
        actives: 0,
      },
      { id: 'c3', nom: 'Autre', slug: 'autre', icone: 'tag', ordre: 3, actif: false, annonces: 1, actives: 0 },
    ];
    serveur((a) => {
      if (a.method === 'GET') return respond(200, cats);
      if (a.method === 'POST')
        return (a.body as { nom: string }).nom === 'Autre'
          ? respond(409, { message: 'La catégorie « Autre » existe déjà.' })
          : respond(201, { id: 'c4', ...(a.body as object) });
      return respond(200, {});
    });
  });

  it('tableau ordre / nom / slug / annonces / visible', async () => {
    render(<CategoriesView />);
    const ligne = (await screen.findByText('Ordinateurs portables')).closest('tr')!;
    expect(ligne).toHaveTextContent('ordinateurs-portables');
    expect(ligne).toHaveTextContent('12 · 9 en ligne');
    expect(within(ligne).getByRole('switch')).toBeChecked();
    const autre = screen.getByText('Autre').closest('tr')!;
    expect(autre).toHaveClass('is-masquee');
    expect(within(autre).getByRole('switch')).not.toBeChecked();
    expect(within(autre).getByText('Masquée')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Monter « Ordinateurs portables »' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descendre « Autre »' })).toBeDisabled();
  });

  it('ajouter « Consoles de jeux » ; doublon → message sous le champ', async () => {
    const user = userEvent.setup();
    render(<CategoriesView />);
    await screen.findByText('Autre');
    const champ = screen.getByLabelText('Nouvelle catégorie');
    await user.type(champ, 'Consoles de jeux{Enter}');
    expect(ecrits()).toEqual([
      { method: 'POST', url: expect.stringMatching(/\/admin\/categories$/), body: { nom: 'Consoles de jeux' } },
    ]);
    expect(await screen.findByRole('status')).toHaveTextContent('Catégorie « Consoles de jeux » ajoutée.');
    expect(champ).toHaveValue('');
    await user.type(champ, 'Autre');
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La catégorie « Autre » existe déjà.');
    expect(champ).toHaveValue('Autre');
    await user.clear(champ);
    await user.type(champ, 'x{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('au moins 2 caractères');
  });

  it('masquer / réafficher', async () => {
    const user = userEvent.setup();
    render(<CategoriesView />);
    await user.click(await screen.findByRole('switch', { name: '« Ordinateurs portables » visible' }));
    expect(ecrits()[0]).toEqual({
      method: 'PATCH',
      url: expect.stringMatching(/\/admin\/categories\/c1$/),
      body: { actif: false },
    });
    expect(await screen.findByRole('status')).toHaveTextContent('masquée');
    await user.click(screen.getByRole('switch', { name: '« Autre » visible' }));
    expect(ecrits()[1].body).toEqual({ actif: true });
  });

  it('renommer (Entrée enregistre, Échap annule) et déplacer', async () => {
    const user = userEvent.setup();
    render(<CategoriesView />);
    await user.click(await screen.findByRole('button', { name: 'Renommer « Autre »' }));
    const champ = screen.getByLabelText('Nouveau nom de « Autre »');
    expect(champ).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Nouveau nom de « Autre »')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Renommer « Autre »' }));
    await user.clear(screen.getByLabelText('Nouveau nom de « Autre »'));
    await user.type(screen.getByLabelText('Nouveau nom de « Autre »'), 'Divers{Enter}');
    expect(ecrits()[0]).toMatchObject({ method: 'PATCH', body: { nom: 'Divers' } });
    expect(await screen.findByRole('status')).toHaveTextContent('renommée en « Divers »');

    await user.click(screen.getByRole('button', { name: 'Descendre « Ordinateurs portables »' }));
    await waitFor(() => expect(ecrits()).toHaveLength(3));
    expect(
      ecrits()
        .slice(1)
        .map((a) => [a.url.split('/').pop(), a.body]),
    ).toEqual([
      ['c2', { ordre: 1 }],
      ['c1', { ordre: 2 }],
    ]);
  });
});

describe('<VendeursView /> (US-22)', () => {
  const vendeurs = [
    {
      id: 'v1',
      prenom: 'Fatou',
      nom: 'Diop',
      telephoneMasque: '+221 77 ••• •• 33',
      ville: 'Thiès',
      statut: 'ACTIF',
      inscritLe: '2026-03-01T10:00:00Z',
      annonces: { total: 3, actives: 2, enAttente: 1 },
    },
    {
      id: 'v2',
      prenom: 'Moussa',
      nom: 'Ndiaye',
      telephoneMasque: '+221 76 ••• •• 12',
      ville: 'Dakar',
      statut: 'SUSPENDU',
      inscritLe: '2026-02-01T10:00:00Z',
      annonces: { total: 0, actives: 0, enAttente: 0 },
    },
    {
      id: 'v3',
      prenom: 'Ndeye',
      nom: 'Sarr',
      telephoneMasque: '+221 70 ••• •• 45',
      ville: 'Ziguinchor',
      statut: 'EN_ATTENTE_OTP',
      inscritLe: '2026-12-01T10:00:00Z',
      annonces: { total: 0, actives: 0, enAttente: 0 },
    },
  ];
  let suppression = 204;
  beforeEach(() => {
    suppression = 204;
    serveur((a) => {
      if (a.method === 'GET') return respond(200, { items: vendeurs, total: 3 });
      if (a.method === 'PATCH')
        return respond(200, {
          id: 'v',
          statut: (a.body as { statut: string }).statut,
          message:
            (a.body as { statut: string }).statut === 'SUSPENDU'
              ? 'Compte suspendu : le vendeur ne peut plus se connecter.'
              : 'Compte réactivé.',
        });
      if (a.method === 'DELETE')
        return suppression === 204
          ? new Response(null, { status: 204 })
          : respond(suppression, { message: 'Compte introuvable.' });
    });
  });
  const setup = (onChange = vi.fn()) => {
    render(
      <MemoryRouter>
        <VendeursView onChange={onChange} />
      </MemoryRouter>,
    );
    return onChange;
  };
  const ligne = (nom: string) => screen.getByText(nom).closest('tr')!;

  it('tableau : numéro masqué, ville, date, annonces, statut ; bouton selon le statut', async () => {
    setup();
    await screen.findByText('Fatou Diop');
    const f = ligne('Fatou Diop');
    expect(f).toHaveTextContent('+221 77 ••• •• 33');
    expect(f).toHaveTextContent('Thiès');
    expect(f).toHaveTextContent('1 mars 2026');
    expect(f).toHaveTextContent('3 · 2 en ligne, 1 en attente');
    expect(within(f).getByText('Actif')).toHaveClass('st-active');
    expect(
      within(f)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Suspendre', 'Supprimer']);
    expect(
      within(ligne('Moussa Ndiaye'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Réactiver', 'Supprimer']);
    expect(within(ligne('Ndeye Sarr')).getByText('Non vérifié')).toBeInTheDocument();
    expect(
      within(ligne('Ndeye Sarr'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Supprimer']);
  });

  it('suspendre et réactiver : appel, message, compteurs du back-office rafraîchis', async () => {
    const user = userEvent.setup();
    const onChange = setup();
    await user.click(await screen.findByRole('button', { name: 'Suspendre Fatou Diop' }));
    expect(ecrits()[0]).toEqual({
      method: 'PATCH',
      url: expect.stringMatching(/\/admin\/users\/v1\/statut$/),
      body: { statut: 'SUSPENDU' },
    });
    expect(await screen.findByRole('status')).toHaveTextContent('ne peut plus se connecter');
    expect(onChange).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Réactiver Moussa Ndiaye' }));
    expect(ecrits()[1].body).toEqual({ statut: 'ACTIF' });
  });

  it('supprimer demande confirmation (focus sur Annuler, Échap ferme), puis supprime', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Supprimer Fatou Diop' }));
    const d = screen.getByRole('alertdialog', { name: 'Supprimer le compte de Fatou Diop ?' });
    expect(d).toHaveTextContent('Le compte, ses 3 annonces et leurs photos seront effacés définitivement.');
    expect(within(d).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(ecrits()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Supprimer Fatou Diop' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(ecrits()[0]).toEqual({ method: 'DELETE', url: expect.stringMatching(/\/admin\/users\/v1$/), body: null });
    expect(await screen.findByRole('status')).toHaveTextContent('Compte de Fatou Diop supprimé, avec ses annonces.');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('échec de suppression : message, la fenêtre reste ouverte', async () => {
    suppression = 404;
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Supprimer Moussa Ndiaye' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Le compte sera effacé définitivement.');
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Compte introuvable.');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('recherche et filtre par statut', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText('Fatou Diop');
    await user.type(screen.getByLabelText('Rechercher un vendeur'), 'thiès');
    await user.selectOptions(screen.getByLabelText('Statut du compte'), 'SUSPENDU');
    await waitFor(() =>
      expect(
        appels.some((a) => a.method === 'GET' && a.url.includes('q=thi%C3%A8s') && a.url.includes('statut=SUSPENDU')),
      ).toBe(true),
    );
  });
});

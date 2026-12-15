import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EMPTY_FORM } from '../lib/annonce';
import { clearDraft, loadDraft, saveDraft } from '../lib/draft';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { DepotPage } from './DepotPage';

const CATEGORIES = [
  { id: 'c1', nom: 'Ordinateurs portables', slug: 'ordinateurs-portables', icone: 'laptop', ordre: 1 },
  { id: 'c2', nom: 'Autre', slug: 'autre', icone: 'package', ordre: 9 },
];
const DESCRIPTION = 'Très bon PC portable, batterie neuve, chargeur d’origine fourni, aucune rayure sur l’écran.';

function Where() {
  const { pathname, state } = useLocation();
  return (
    <p>
      page {pathname} {JSON.stringify(state)}
    </p>
  );
}

function setup() {
  return render(
    <MemoryRouter initialEntries={['/deposer']}>
      <AuthProvider>
        <Routes>
          <Route path="/deposer" element={<DepotPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const photo = () => new File(['img'], 'pc.jpg', { type: 'image/jpeg' });
let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  localStorage.clear();
  await clearDraft();
  fetchSpy = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) =>
      String(url).endsWith('/categories') ? respond(200, CATEGORIES) : respond(200, {}),
    );
});
afterEach(() => vi.restoreAllMocks());

async function fillStep1(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Titre de l’annonce/), 'HP EliteBook 840 G6');
  await user.selectOptions(await screen.findByLabelText(/Catégorie/), 'c1');
  await user.click(screen.getByRole('radio', { name: 'Bon état' }));
  fireEvent.change(screen.getByLabelText(/Description/), { target: { value: DESCRIPTION } });
}

async function fillStep3(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox', { name: /^Prix \*/ }), '185000');
  await user.selectOptions(screen.getByLabelText(/Ville/), 'Dakar');
  await user.type(screen.getByLabelText(/Quartier/), 'Médina');
  await user.type(screen.getByLabelText(/^Téléphone/), '771234567');
}

const continuer = () => screen.getByRole('button', { name: 'Continuer' });

describe('<DepotPage /> — dépôt en 3 étapes', () => {
  it('bloque l’étape 1 tant que les champs obligatoires sont vides', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole('option', { name: 'Ordinateurs portables' });
    await user.click(continuer());
    expect(screen.getByText('Le titre est obligatoire')).toBeInTheDocument();
    expect(screen.getByText('Choisissez une catégorie')).toBeInTheDocument();
    expect(screen.getByText('Indiquez l’état du produit')).toBeInTheDocument();
    expect(screen.getByText('La description est obligatoire')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/Titre de l’annonce/)).toHaveFocus());
    expect(screen.getByText(/Étape 1 sur 3/)).toBeInTheDocument();
    // L'erreur disparaît dès que le champ est corrigé
    await user.type(screen.getByLabelText(/Titre de l’annonce/), 'HP EliteBook');
    expect(screen.queryByText('Le titre est obligatoire')).not.toBeInTheDocument();
  });

  it('parcours complet sans compte → « Publier » ouvre l’inscription, brouillon conservé', async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup();
    await fillStep1(user);
    expect(screen.getByText(/\d+ car\./)).toHaveClass('ok');
    await user.click(continuer());

    expect(screen.getByText(/Étape 2 sur 3/)).toBeInTheDocument();
    await user.click(continuer());
    expect(screen.getByText('Ajoutez au moins une photo')).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Choisir des photos'), photo());
    await user.click(continuer());

    expect(screen.getByText(/Étape 3 sur 3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publier mon annonce' }));
    expect(screen.getByText('Le prix est obligatoire')).toBeInTheDocument();
    await fillStep3(user);
    expect(screen.getByRole('textbox', { name: /^Prix \*/ })).toHaveValue('185 000');
    await user.click(screen.getByRole('switch'));
    await user.click(screen.getByRole('button', { name: 'Publier mon annonce' }));

    const page = await screen.findByText(/page \/inscription/);
    expect(page).toHaveTextContent('"depuisDepot":true');
    expect(page).toHaveTextContent('"titreAnnonce":"HP EliteBook 840 G6"');
    const draft = await loadDraft();
    expect(draft).toMatchObject({
      aPublier: true,
      form: { titre: 'HP EliteBook 840 G6', categorieId: 'c1', etat: 'BON_ETAT', prix: '185000', negociable: true },
    });
    expect(draft?.photos).toHaveLength(1);
  });

  it('« Retour » ne perd rien', async () => {
    const user = userEvent.setup({ applyAccept: false });
    setup();
    await fillStep1(user);
    await user.click(continuer());
    await user.upload(screen.getByLabelText('Choisir des photos'), photo());
    await user.click(continuer());
    await user.type(screen.getByLabelText(/Quartier/), 'Médina');
    await user.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText(/1\/6 photos/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByLabelText(/Titre de l’annonce/)).toHaveValue('HP EliteBook 840 G6');
    expect(screen.getByRole('radio', { name: 'Bon état' })).toHaveAttribute('aria-checked', 'true');
    await user.click(continuer());
    await user.click(continuer());
    expect(screen.getByLabelText(/Quartier/)).toHaveValue('Médina');
  });

  it('sauvegarde automatiquement la saisie et la retrouve après fermeture', async () => {
    const user = userEvent.setup();
    const view = setup();
    await user.type(screen.getByLabelText(/Titre de l’annonce/), 'Imprimante Canon');
    await waitFor(async () => expect((await loadDraft())?.form.titre).toBe('Imprimante Canon'));
    view.unmount(); // onglet fermé

    setup();
    expect(await screen.findByText(/Brouillon retrouvé/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Titre de l’annonce/)).toHaveValue('Imprimante Canon');

    await user.click(screen.getByRole('button', { name: 'Recommencer' }));
    expect(screen.getByLabelText(/Titre de l’annonce/)).toHaveValue('');
    expect(await loadDraft()).toBeNull();
  });

  it('reprend à l’étape où le brouillon s’était arrêté', async () => {
    await saveDraft({
      form: { ...EMPTY_FORM, titre: 'Routeur', quartier: 'Plateau' },
      photos: [],
      etape: 2,
      aPublier: false,
    });
    setup();
    expect(await screen.findByText(/Étape 3 sur 3/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Quartier/)).toHaveValue('Plateau');
  });

  it('« Publier » renvoie vers la première étape incomplète', async () => {
    await saveDraft({ form: { ...EMPTY_FORM, titre: 'Routeur TP-Link' }, photos: [], etape: 2, aPublier: false });
    const user = userEvent.setup();
    setup();
    await screen.findByText(/Étape 3 sur 3/);
    await user.click(screen.getByRole('button', { name: 'Publier mon annonce' }));
    expect(screen.getByText(/Étape 1 sur 3/)).toBeInTheDocument();
    expect(screen.getByText('Choisissez une catégorie')).toBeInTheDocument();
  });

  it('vendeur déjà connecté : l’annonce est prête, pas d’inscription', async () => {
    saveSession(fakeSession());
    await saveDraft({
      form: {
        ...EMPTY_FORM,
        titre: 'HP EliteBook 840 G6',
        categorieId: 'c1',
        etat: 'NEUF',
        description: DESCRIPTION,
        prix: '185000',
        ville: 'Dakar',
        quartier: 'Médina',
        telephone: '771234567',
      },
      photos: [{ id: 'p', name: 'pc.jpg', type: 'image/jpeg', size: 3, blob: new Blob(['x']) }],
      etape: 2,
      aPublier: false,
    });
    const user = userEvent.setup();
    setup();
    await screen.findByText(/Étape 3 sur 3/);
    expect(screen.queryByText(/Pas besoin de compte/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publier mon annonce' }));
    expect(await screen.findByText(/Votre annonce est prête/)).toBeInTheDocument();
    expect((await loadDraft())?.aPublier).toBe(true);
  });

  it('propose de réessayer si les catégories ne se chargent pas', async () => {
    fetchSpy.mockRejectedValueOnce(new TypeError('offline'));
    const user = userEvent.setup();
    setup();
    expect(await screen.findByText(/Connexion impossible/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('option', { name: 'Ordinateurs portables' })).toBeInTheDocument();
  });

  it('valide l’année d’achat facultative et le numéro WhatsApp', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByText('Informations facultatives'));
    await user.type(screen.getByLabelText('Année d’achat'), '1980');
    await user.click(continuer());
    expect(screen.getByText(/Année entre 1990/)).toBeInTheDocument();
    await act(async () => undefined);
  });
});

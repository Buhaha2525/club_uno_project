import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RegisterPage, validate } from './RegisterPage';

const valid = {
  prenom: 'Moussa',
  nom: 'Diop',
  telephone: '77 123 45 67',
  email: '',
  password: 'motdepasse',
  ville: 'Dakar',
};

function Verification() {
  const s = useLocation().state as { telephone: string };
  return <p>verification {s.telephone}</p>;
}

function setup(state?: object) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/inscription', state }]}>
      <Routes>
        <Route path="/inscription" element={<RegisterPage />} />
        <Route path="/verification" element={<Verification />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function fill(user: ReturnType<typeof userEvent.setup>, f = valid) {
  if (f.prenom) await user.type(screen.getByLabelText(/Prénom/), f.prenom);
  if (f.nom) await user.type(screen.getByLabelText(/^Nom/), f.nom);
  if (f.telephone) await user.type(screen.getByLabelText(/Téléphone/), f.telephone);
  if (f.email) await user.type(screen.getByLabelText(/Email/), f.email);
  if (f.password) await user.type(screen.getByLabelText(/^Mot de passe/), f.password);
  if (f.ville) await user.selectOptions(screen.getByLabelText(/Ville/), f.ville);
}

const mockFetch = (status: number, body: object) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe('validate', () => {
  it('accepte un formulaire complet', () => expect(validate(valid)).toEqual({}));
  it('signale chaque champ obligatoire', () =>
    expect(Object.keys(validate({ prenom: '', nom: '', telephone: '', email: '', password: '', ville: '' }))).toEqual([
      'prenom',
      'nom',
      'telephone',
      'password',
      'ville',
    ]));
  it('refuse un numéro non sénégalais', () =>
    expect(validate({ ...valid, telephone: '79 123 45 67' }).telephone).toMatch(/invalide/));
  it('refuse un email mal formé mais accepte un email vide', () => {
    expect(validate({ ...valid, email: 'abc' }).email).toBe('Adresse email invalide');
    expect(validate({ ...valid, email: '' }).email).toBeUndefined();
  });
});

describe('<RegisterPage />', () => {
  it('affiche les erreurs sous les champs sans appeler l’API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = setup();
    await user.click(screen.getByRole('button', { name: /Recevoir mon code/ }));
    expect(screen.getByText('Le prénom est obligatoire')).toBeInTheDocument();
    expect(screen.getByText('Le mot de passe doit contenir au moins 8 caractères')).toBeInTheDocument();
    expect(screen.getByText('Choisissez une ville dans la liste')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('formate le numéro pendant la saisie', async () => {
    const user = setup();
    await user.type(screen.getByLabelText(/Téléphone/), '771234567');
    expect(screen.getByLabelText(/Téléphone/)).toHaveValue('77 123 45 67');
  });

  it('envoie le formulaire puis redirige vers la vérification', async () => {
    const fetchSpy = mockFetch(201, { message: 'ok', telephone: '771234567', telephoneMasque: '+221 77 ••• •• 67' });
    const user = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: /Recevoir mon code/ }));
    await waitFor(() => expect(screen.getByText('verification 771234567')).toBeInTheDocument());
    const sent = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(sent).toEqual({
      prenom: 'Moussa',
      nom: 'Diop',
      telephone: '77 123 45 67',
      password: 'motdepasse',
      ville: 'Dakar',
    });
  });

  it('affiche l’erreur 409 sous le téléphone avec un lien de connexion', async () => {
    const msg = 'Ce numéro est déjà associé à un compte. Connectez-vous.';
    mockFetch(409, { statusCode: 409, message: msg, errors: { telephone: msg } });
    const user = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: /Recevoir mon code/ }));
    expect(await screen.findByText(/déjà associé à un compte/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Se connecter' })).toHaveLength(2);
  });

  it('affiche un message clair si le serveur est injoignable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const user = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: /Recevoir mon code/ }));
    expect(await screen.findByText(/Connexion impossible/)).toBeInTheDocument();
  });

  it('affiche « Votre annonce est enregistrée » quand on vient du dépôt (US-06)', () => {
    setup({ depuisDepot: true, titreAnnonce: 'HP EliteBook 840 G6' });
    expect(screen.getByText(/Votre annonce « HP EliteBook 840 G6 » est enregistrée ✓/)).toBeInTheDocument();
  });
});

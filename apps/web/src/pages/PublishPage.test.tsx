import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EMPTY_FORM } from '../lib/annonce';
import { clearDraft, saveDraft } from '../lib/draft';
import { saveSession } from '../lib/session';
import { fakeSession, respond } from '../test-utils';
import { PublishPage } from './PublishPage';

const TICKET = {
  provider: 'local',
  uploadUrl: 'http://api/uploads/photos',
  fileField: 'photo',
  fields: {},
  maxBytes: 1,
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
    <MemoryRouter initialEntries={['/publication']}>
      <AuthProvider>
        <Routes>
          <Route path="/publication" element={<PublishPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

beforeEach(async () => {
  localStorage.clear();
  saveSession(fakeSession());
  await clearDraft();
  await saveDraft({
    form: {
      ...EMPTY_FORM,
      titre: 'HP EliteBook',
      categorieId: 'c1',
      etat: 'NEUF',
      prix: '1000',
      telephone: '771234567',
    },
    photos: [{ id: 'p', name: 'p.jpg', type: 'image/jpeg', size: 1, blob: new Blob(['x']) }],
    etape: 2,
    aPublier: true,
  });
});
afterEach(() => vi.restoreAllMocks());

describe('<PublishPage />', () => {
  it('publie puis ouvre l’espace vendeur avec le message de confirmation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/uploads/signature')
        ? respond(200, TICKET)
        : String(url).endsWith('/uploads/photos')
          ? respond(201, { publicId: 'annonces/u/p.jpg', url: 'u' })
          : String(url).endsWith('/annonces')
            ? respond(201, { id: 'a1', statut: 'EN_ATTENTE' })
            : respond(200, {}),
    );
    setup();
    expect(await screen.findByText(/page \/vendeur/)).toHaveTextContent(
      'Annonce envoyée ✓ Elle sera visible après validation.',
    );
  });

  it('affiche l’erreur et permet de réessayer', async () => {
    let fail = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/me')) return respond(200, {});
      if (fail) throw new TypeError('offline');
      if (String(url).endsWith('/uploads/signature')) return respond(200, TICKET);
      return String(url).endsWith('/uploads/photos')
        ? respond(201, { publicId: 'annonces/u/p.jpg', url: 'u' })
        : respond(201, { id: 'a1', statut: 'EN_ATTENTE' });
    });
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('La connexion a été coupée');
    expect(screen.getByRole('link', { name: 'Modifier l’annonce' })).toHaveAttribute('href', '/deposer');
    fail = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/page \/vendeur/)).toBeInTheDocument();
  });

  it('sans brouillon : propose d’aller à l’espace vendeur', async () => {
    await clearDraft();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, {}));
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucune annonce en attente');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aller à mon espace' })).toBeInTheDocument();
  });
});

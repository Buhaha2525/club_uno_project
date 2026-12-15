import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { readSession } from '../lib/session';
import { fakeSession } from '../test-utils';
import { VerifyOtpPage } from './VerifyOtpPage';

const STATE = { telephone: '771234567', telephoneMasque: '+221 77 ••• •• 67' };
const SESSION = fakeSession();

function setup(state: object | null = STATE) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/verification', state }]}>
      <AuthProvider>
        <Routes>
          <Route path="/verification" element={<VerifyOtpPage />} />
          <Route path="/vendeur" element={<p>espace vendeur</p>} />
          <Route path="/inscription" element={<p>page inscription</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const boxes = () => screen.getAllByLabelText(/Chiffre \d/) as HTMLInputElement[];
const respond = (status: number, body: object) => new Response(JSON.stringify(body), { status });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('<VerifyOtpPage />', () => {
  it('renvoie vers l’inscription si aucun numéro n’est connu', () => {
    setup(null);
    expect(screen.getByText('page inscription')).toBeInTheDocument();
  });

  it('affiche le numéro masqué et 6 cases, la première pour le remplissage automatique', () => {
    setup();
    expect(screen.getByText('+221 77 ••• •• 67')).toBeInTheDocument();
    expect(boxes()).toHaveLength(6);
    expect(boxes()[0]).toHaveAttribute('autocomplete', 'one-time-code');
    expect(boxes()[0]).toHaveAttribute('inputmode', 'numeric');
  });

  it('passe à la case suivante, valide automatiquement et ouvre l’espace vendeur', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, SESSION));
    setup();
    const user = userEvent.setup();
    await user.type(boxes()[0], '48291');
    expect(boxes()[5]).toHaveFocus();
    await user.type(boxes()[5], '3');
    await waitFor(() => expect(screen.getByText('espace vendeur')).toBeInTheDocument());
    expect(JSON.parse(fetchSpy.mock.calls[0][1]!.body as string)).toEqual({ telephone: '771234567', code: '482913' });
    expect(readSession()).toEqual(SESSION);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('accepte le collage du code complet', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, SESSION));
    setup();
    fireEvent.paste(boxes()[2], { clipboardData: { getData: () => 'Code : 482 913' } });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(JSON.parse(fetchSpy.mock.calls[0][1]!.body as string).code).toBe('482913');
  });

  it('accepte le remplissage automatique Android (6 chiffres dans la première case)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, SESSION));
    setup();
    fireEvent.change(boxes()[0], { target: { value: '482913' } });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(
      boxes()
        .map((b) => b.value)
        .join(''),
    ).toBe('482913');
  });

  it('affiche le message de l’API et vide les cases si le code est faux', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(400, { message: 'Code incorrect — 4 essais restants' }));
    setup();
    fireEvent.change(boxes()[0], { target: { value: '000000' } });
    expect(await screen.findByText('Code incorrect — 4 essais restants')).toBeInTheDocument();
    expect(boxes().every((b) => b.value === '')).toBe(true);
    expect(readSession()).toBeNull();
  });

  it('remet le curseur dans la première case après un code faux, pour ressaisir directement', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(400, { message: 'Code incorrect — 4 essais restants' }));
    setup();
    const user = userEvent.setup();
    await user.type(boxes()[0], '000000');
    await screen.findByText('Code incorrect — 4 essais restants');
    expect(boxes()[0]).toHaveFocus();
  });

  it('revient à la case précédente avec la touche effacer', async () => {
    setup();
    const user = userEvent.setup();
    await user.type(boxes()[0], '12');
    await user.keyboard('{Backspace}');
    expect(boxes()[1]).toHaveFocus();
    expect(boxes()[1].value).toBe('');
  });

  it('affiche un compte à rebours de 45 s puis le bouton « Renvoyer le code »', () => {
    vi.useFakeTimers();
    setup();
    expect(screen.getByText('Renvoyer le code dans 0:45')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('Renvoyer le code dans 0:44')).toBeInTheDocument();
    for (let i = 0; i < 44; i++) act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('button', { name: 'Renvoyer le code' })).toBeInTheDocument();
  });

  it('renvoie un code et relance le compte à rebours', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, { message: 'ok' }));
    setup();
    for (let i = 0; i < 45; i++) act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    expect(await screen.findByText(/Nouveau code envoyé/)).toBeInTheDocument();
    expect(fetchSpy.mock.calls[0][0]).toMatch(/\/auth\/resend-otp$/);
    expect(screen.getByText('Renvoyer le code dans 0:45')).toBeInTheDocument();
  });

  it('applique le délai renvoyé par l’API quand trop de codes ont été demandés', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      respond(429, {
        message: 'Trop de codes demandés pour ce numéro. Réessayez dans une heure.',
        retryAfterSeconds: 1800,
      }),
    );
    setup();
    for (let i = 0; i < 45; i++) act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    expect(await screen.findByText(/Trop de codes demandés/)).toBeInTheDocument();
    expect(screen.getByText('Renvoyer le code dans 30:00')).toBeInTheDocument();
  });
});

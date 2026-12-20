import { ClipboardEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { loadDraft } from '../lib/draft';
import { Session } from '../lib/session';

export const RESEND_DELAY_S = 45;
const LENGTH = 6;

interface LocationState {
  telephone?: string;
  telephoneMasque?: string;
  depuisDepot?: boolean;
  /** Arrivée depuis /connexion : compte jamais vérifié (OTP_REQUIRED). */
  message?: string;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function VerifyOtpPage() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const state = (useLocation().state ?? {}) as LocationState;
  const [digits, setDigits] = useState<string[]>(Array(LENGTH).fill(''));
  const [error, setError] = useState('');
  const [info, setInfo] = useState(state.message ?? '');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_DELAY_S);
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const submitted = useRef('');

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  useEffect(() => refs.current[0]?.focus(), []);

  const code = digits.join('');

  const verify = async (value: string) => {
    if (value.length !== LENGTH || busy || submitted.current === value) return;
    submitted.current = value;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const session = await api<Session>('/auth/verify-otp', {
        method: 'POST',
        json: { telephone: state.telephone, code: value },
      });
      signIn(session);
      // Annonce saisie avant l'inscription : elle part tout de suite (US-06).
      const pending = state.depuisDepot || (await loadDraft())?.aPublier;
      navigate(pending ? '/publication' : '/vendeur', { replace: true, state: { bienvenue: true } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Une erreur est survenue. Réessayez.');
      setDigits(Array(LENGTH).fill(''));
      submitted.current = '';
      refs.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  };

  // Validation automatique dès que les 6 chiffres sont saisis (ou collés / remplis par Android).
  useEffect(() => {
    if (code.length === LENGTH) void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (!state.telephone) return <Navigate to="/inscription" replace />;

  const fill = (start: number, raw: string) => {
    const chars = raw
      .replace(/\D/g, '')
      .slice(0, LENGTH - start)
      .split('');
    if (!chars.length) return;
    const next = [...digits];
    chars.forEach((c, i) => (next[start + i] = c));
    setDigits(next);
    setError('');
    refs.current[Math.min(start + chars.length, LENGTH - 1)]?.focus();
  };

  const onChange = (i: number, value: string) => {
    if (value === '') {
      const next = [...digits];
      next[i] = '';
      setDigits(next);
      return;
    }
    // Plusieurs chiffres d'un coup = remplissage automatique Android ou collage.
    fill(value.length > 1 ? 0 : i, value.length > 1 ? value : value.slice(-1));
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      const next = [...digits];
      next[i - 1] = '';
      setDigits(next);
      refs.current[i - 1]?.focus();
      e.preventDefault();
    }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < LENGTH - 1) refs.current[i + 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    fill(0, e.clipboardData.getData('text'));
  };

  const resend = async () => {
    setError('');
    setInfo('');
    try {
      await api('/auth/resend-otp', { method: 'POST', json: { telephone: state.telephone } });
      setInfo('Nouveau code envoyé. L’ancien code n’est plus valable.');
      setDigits(Array(LENGTH).fill(''));
      submitted.current = '';
      setWait(RESEND_DELAY_S);
      refs.current[0]?.focus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 429 && typeof err.body.retryAfterSeconds === 'number') {
        setWait(Math.min(err.body.retryAfterSeconds, 3600));
      }
      setError(err instanceof ApiError ? err.message : 'Une erreur est survenue. Réessayez.');
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== LENGTH) setError('Saisissez les 6 chiffres du code reçu par SMS');
    else void verify(code);
  };

  return (
    <form onSubmit={submit} noValidate>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
      </header>
      <main className="page otp-page">
        <h1>Vérifiez votre numéro</h1>
        <p className="sub">
          Code envoyé au <strong>{state.telephoneMasque}</strong>
        </p>

        <div className="otp" role="group" aria-label="Code de vérification à 6 chiffres">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="otp-digit"
              value={d}
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={i === 0 ? LENGTH : 1}
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              aria-label={`Chiffre ${i + 1}`}
              aria-invalid={!!error}
              readOnly={busy}
              onChange={(e) => onChange(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={onPaste}
              onFocus={(e) => e.target.select()}
            />
          ))}
        </div>

        {error && (
          <p className="error center-text" role="alert">
            {error}
          </p>
        )}
        {info && (
          <p className="note" role="status">
            {info}
          </p>
        )}

        <p className="center">
          {wait > 0 ? (
            <>Renvoyer le code dans {mmss(wait)}</>
          ) : (
            <button type="button" className="link-btn" onClick={resend}>
              Renvoyer le code
            </button>
          )}
        </p>
        <p className="center">
          Mauvais numéro ? <Link to="/inscription">Modifier</Link>
        </p>
      </main>
      <div className="sticky-bar">
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy || code.length !== LENGTH}>
            {busy ? 'Vérification…' : 'Valider'}
          </button>
        </div>
      </div>
    </form>
  );
}

import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AUTH_MESSAGES } from '../auth/messages';
import { HOME_BY_ROLE } from '../auth/messages';
import { loadDraft } from '../lib/draft';
import { Session } from '../lib/session';
import { formatPhone, normalizePhone, PHONE_ERROR } from '../lib/phone';

interface LocationState {
  from?: string;
  message?: string;
  depuisDepot?: boolean;
}

type Errors = { telephone?: string; password?: string };

export function LoginPage() {
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const state = (useLocation().state ?? {}) as LocationState;
  const [telephone, setTelephone] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [general, setGeneral] = useState('');
  const [busy, setBusy] = useState(false);

  // Déjà connecté : directement dans son espace.
  if (user && !busy) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  /** Retour à la page demandée, sauf si elle appartient à l'espace d'un autre rôle. */
  const destination = (s: Session) => {
    const home = HOME_BY_ROLE[s.user.role];
    const from = state.from;
    if (!from || from === '/connexion') return home;
    const espaces = Object.values(HOME_BY_ROLE) as string[];
    const espace = espaces.find((e) => from === e || from.startsWith(`${e}/`));
    return espace && espace !== home ? home : from;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneral('');
    const found: Errors = {};
    if (!telephone.trim()) found.telephone = 'Saisissez votre numéro de téléphone';
    else if (!normalizePhone(telephone)) found.telephone = PHONE_ERROR;
    if (!password) found.password = 'Saisissez votre mot de passe';
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(found.telephone ? 'f-telephone' : 'f-password')?.focus();
      return;
    }
    setBusy(true);
    try {
      const session = await api<Session>('/auth/login', { method: 'POST', json: { telephone, password } });
      signIn(session);
      // « Déjà un compte ? » depuis le dépôt : l'annonce enregistrée part après la connexion (US-06).
      const pending = state.depuisDepot || (await loadDraft())?.aPublier;
      navigate(pending && session.user.role === 'VENDEUR' ? '/publication' : destination(session), { replace: true });
    } catch (err) {
      setBusy(false);
      if (!(err instanceof ApiError)) return setGeneral('Une erreur est survenue. Réessayez.');
      if (err.code === 'OTP_REQUIRED') {
        navigate('/verification', {
          state: {
            telephone: err.body.telephone,
            telephoneMasque: err.body.telephoneMasque,
            depuisDepot: state.depuisDepot,
            message: err.message,
          },
        });
        return;
      }
      if (Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors as Errors);
      else setGeneral(err.message);
      if (err.status === 401) {
        setPassword('');
        document.getElementById('f-password')?.focus();
      }
    }
  };

  const errorOf = (k: keyof Errors) =>
    errors[k] ? (
      <p className="error" id={`e-${k}`} role="alert">
        {errors[k]}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
      </header>
      <main className="page">
        <h1>Connexion</h1>
        <p className="sub">Accédez à votre espace vendeur avec votre numéro de téléphone.</p>
        {state.message &&
          !general &&
          // Compte suspendu (US-22) : une alerte, pas une simple information.
          (state.message === AUTH_MESSAGES.suspended ? (
            <div className="alert" role="alert">
              {state.message}
            </div>
          ) : (
            <div className="note" role="status">
              {state.message}
            </div>
          ))}
        {general && (
          <div className="alert" role="alert">
            {general}
          </div>
        )}

        <div className="field">
          <label htmlFor="f-telephone">Téléphone</label>
          <div className="prefix">
            <span aria-hidden="true">+221</span>
            <input
              id="f-telephone"
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="username"
              placeholder="77 123 45 67"
              value={telephone}
              onChange={(e) => {
                const v = e.target.value;
                setTelephone(/^\s*(\+|00)/.test(v) ? v : formatPhone(v));
                setErrors({ ...errors, telephone: undefined });
              }}
              aria-invalid={!!errors.telephone}
              aria-describedby={errors.telephone ? 'e-telephone' : undefined}
            />
          </div>
          {errorOf('telephone')}
        </div>

        <div className="field">
          <label htmlFor="f-password">Mot de passe</label>
          <div className="password">
            <input
              id="f-password"
              className="input"
              type={showPwd ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors({ ...errors, password: undefined });
              }}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'e-password' : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {showPwd ? 'Masquer' : 'Afficher'}
            </button>
          </div>
          {errorOf('password')}
        </div>

        <p className="center">
          Pas encore de compte ?{' '}
          <Link to="/inscription" state={{ depuisDepot: state.depuisDepot }}>
            Créer un compte vendeur
          </Link>
        </p>
      </main>
      <div className="sticky-bar">
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </div>
      </div>
    </form>
  );
}

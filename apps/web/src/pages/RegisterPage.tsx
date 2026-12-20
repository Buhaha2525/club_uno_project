import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { loadDraft } from '../lib/draft';
import { formatPhone, normalizePhone, PHONE_ERROR } from '../lib/phone';
import { VILLES } from '../lib/villes';

type Field = 'prenom' | 'nom' | 'telephone' | 'email' | 'password' | 'ville';
type Form = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;

/** Arrivée depuis le dépôt d'annonce (US-06) : navigate('/inscription', { state: { depuisDepot: true, titreAnnonce } }) */
interface LocationState {
  depuisDepot?: boolean;
  titreAnnonce?: string;
}

export interface RegisterResponse {
  message: string;
  telephone: string;
  telephoneMasque: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Mêmes règles que RegisterDto côté API, pour afficher les erreurs sans attendre le serveur. */
export function validate(f: Form): Errors {
  const e: Errors = {};
  if (!f.prenom.trim()) e.prenom = 'Le prénom est obligatoire';
  else if (f.prenom.trim().length > 60) e.prenom = 'Le prénom ne doit pas dépasser 60 caractères';
  if (!f.nom.trim()) e.nom = 'Le nom est obligatoire';
  else if (f.nom.trim().length > 60) e.nom = 'Le nom ne doit pas dépasser 60 caractères';
  if (!f.telephone.trim()) e.telephone = 'Le numéro de téléphone est obligatoire';
  else if (!normalizePhone(f.telephone)) e.telephone = PHONE_ERROR;
  if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) e.email = 'Adresse email invalide';
  if (f.password.length < 8) e.password = 'Le mot de passe doit contenir au moins 8 caractères';
  else if (f.password.length > 72) e.password = 'Le mot de passe ne doit pas dépasser 72 caractères';
  if (!f.ville) e.ville = 'Choisissez une ville dans la liste';
  return e;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const state = (useLocation().state ?? {}) as LocationState;
  const [form, setForm] = useState<Form>({ prenom: '', nom: '', telephone: '', email: '', password: '', ville: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [general, setGeneral] = useState('');
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [titreAnnonce, setTitreAnnonce] = useState(state.titreAnnonce ?? '');

  // Annonce saisie avant l'inscription : téléphone et ville repris du brouillon, sans ressaisie (US-06).
  useEffect(() => {
    if (!state.depuisDepot) return;
    let alive = true;
    loadDraft().then((d) => {
      if (!alive || !d) return;
      const tel = normalizePhone(d.form.telephone);
      setForm((f) => ({
        ...f,
        telephone: f.telephone || (tel ? formatPhone(tel) : ''),
        ville: f.ville || ((VILLES as readonly string[]).includes(d.form.ville) ? d.form.ville : ''),
      }));
      setTitreAnnonce((t) => t || d.form.titre.trim());
    });
    return () => {
      alive = false;
    };
  }, [state.depuisDepot]);

  const set = (k: Field, v: string) => {
    const next = { ...form, [k]: v };
    setForm(next);
    if (touched[k]) setErrors({ ...errors, [k]: validate(next)[k] });
    if (k === 'telephone') setPhoneTaken(false);
  };
  const blur = (k: Field) => {
    setTouched({ ...touched, [k]: true });
    setErrors({ ...errors, [k]: validate(form)[k] });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneral('');
    const found = validate(form);
    setErrors(found);
    setTouched({ prenom: true, nom: true, telephone: true, email: true, password: true, ville: true });
    if (Object.keys(found).length) {
      document.getElementById(`f-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await api<RegisterResponse>('/auth/register', {
        method: 'POST',
        json: {
          prenom: form.prenom.trim(),
          nom: form.nom.trim(),
          telephone: form.telephone,
          email: form.email.trim() || undefined,
          password: form.password,
          ville: form.ville,
        },
      });
      navigate('/verification', {
        state: { telephone: res.telephone, telephoneMasque: res.telephoneMasque, depuisDepot: state.depuisDepot },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors as Errors);
        setPhoneTaken(err.status === 409);
        if (!Object.keys(err.fieldErrors).length) setGeneral(err.message);
      } else {
        setGeneral('Une erreur est survenue. Réessayez.');
      }
    } finally {
      setBusy(false);
    }
  };

  const err = (k: Field) =>
    errors[k] ? (
      <p className="error" id={`e-${k}`} role="alert">
        {errors[k]}
        {k === 'telephone' && phoneTaken && (
          <>
            {' '}
            <Link to="/connexion" state={state}>
              Se connecter
            </Link>
          </>
        )}
      </p>
    ) : null;
  const aria = (k: Field) => ({
    id: `f-${k}`,
    'aria-invalid': !!errors[k],
    'aria-describedby': errors[k] ? `e-${k}` : undefined,
  });

  return (
    <form onSubmit={submit} noValidate>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
      </header>
      <main className="page">
        {state.depuisDepot && (
          <div className="note">
            Votre annonce {titreAnnonce ? `« ${titreAnnonce.slice(0, 40)} » ` : ''}est enregistrée ✓
          </div>
        )}
        <h1>Créez votre compte vendeur</h1>
        <p className="sub">
          Votre numéro de téléphone sera votre identifiant. Un code de vérification vous sera envoyé par SMS.
        </p>
        {general && (
          <div className="alert" role="alert">
            {general}
          </div>
        )}

        <div className="row">
          <div className="field">
            <label htmlFor="f-prenom">
              Prénom <span className="req">*</span>
            </label>
            <input
              className="input"
              autoComplete="given-name"
              value={form.prenom}
              onChange={(e) => set('prenom', e.target.value)}
              onBlur={() => blur('prenom')}
              {...aria('prenom')}
            />
            {err('prenom')}
          </div>
          <div className="field">
            <label htmlFor="f-nom">
              Nom <span className="req">*</span>
            </label>
            <input
              className="input"
              autoComplete="family-name"
              value={form.nom}
              onChange={(e) => set('nom', e.target.value)}
              onBlur={() => blur('nom')}
              {...aria('nom')}
            />
            {err('nom')}
          </div>
        </div>

        <div className="field">
          <label htmlFor="f-telephone">
            Téléphone <span className="req">*</span>
          </label>
          <div className="prefix">
            <span aria-hidden="true">+221</span>
            <input
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="77 123 45 67"
              value={form.telephone}
              onChange={(e) =>
                set('telephone', /^\s*(\+|00)/.test(e.target.value) ? e.target.value : formatPhone(e.target.value))
              }
              onBlur={() => blur('telephone')}
              {...aria('telephone')}
            />
          </div>
          {err('telephone') ?? <p className="hint">Orange, Free ou Expresso : 70, 75, 76, 77, 78 ou fixe 33</p>}
        </div>

        <div className="field">
          <label htmlFor="f-email">
            Email <span className="optional">(facultatif)</span>
          </label>
          <input
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            onBlur={() => blur('email')}
            {...aria('email')}
          />
          {err('email')}
        </div>

        <div className="field">
          <label htmlFor="f-password">
            Mot de passe <span className="req">*</span>
          </label>
          <div className="password">
            <input
              className="input"
              type={showPwd ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
              onBlur={() => blur('password')}
              {...aria('password')}
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {showPwd ? 'Masquer' : 'Afficher'}
            </button>
          </div>
          {err('password') ?? <p className="hint">8 caractères minimum</p>}
        </div>

        <div className="field">
          <label htmlFor="f-ville">
            Ville de résidence <span className="req">*</span>
          </label>
          <select
            className="input"
            value={form.ville}
            onChange={(e) => set('ville', e.target.value)}
            onBlur={() => blur('ville')}
            {...aria('ville')}
          >
            <option value="">Choisir…</option>
            {VILLES.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          {err('ville')}
        </div>

        <p className="center">
          Déjà un compte ?{' '}
          <Link to="/connexion" state={state}>
            Se connecter
          </Link>
        </p>
      </main>
      <div className="sticky-bar">
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Création du compte…' : 'Recevoir mon code par SMS'}
          </button>
        </div>
      </div>
    </form>
  );
}

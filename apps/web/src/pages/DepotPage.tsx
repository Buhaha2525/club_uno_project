import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PhotoManager } from '../components/PhotoManager';
import { ensurePrincipale } from '../lib/photos';
import {
  ANNEE_MIN,
  DepotErrors,
  DepotField,
  DepotForm,
  DESCRIPTION_CONSEILLEE,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  EMPTY_FORM,
  ETATS,
  firstInvalidStep,
  formatPrix,
  STEP_FIELDS,
  STEPS,
  TITRE_MAX,
  validateStep,
} from '../lib/annonce';
import { useCategories } from '../lib/categories';
import { clearDraft, DraftPhoto, loadDraft, saveDraft } from '../lib/draft';
import {
  AnnonceDetail,
  enregistrerModifications,
  fetchPourModification,
  MODIF_MESSAGES,
  versFormulaire,
} from '../lib/modifier';
import { formatPhone } from '../lib/phone';
import { PublishError, PublishProgress } from '../lib/publish';
import { VILLES } from '../lib/villes';

/** Délai entre la dernière frappe et l'écriture du brouillon (et écriture immédiate si on quitte la page). */
export const AUTOSAVE_MS = 300;

const isEmpty = (f: DepotForm, photos: DraftPhoto[]) => !photos.length && Object.values(f).every((v) => !v);

const phoneInput = (v: string) => (/^\s*(\+|00)/.test(v) ? v : formatPhone(v));

/**
 * Dépôt d'annonce en 3 étapes (US-04). Sur /modifier/:id (US-17), le même formulaire est pré-rempli
 * avec l'annonce du vendeur, sans brouillon local, et « Enregistrer » envoie la modification.
 */
export function DepotPage() {
  const navigate = useNavigate();
  const { id: editId } = useParams();
  const edition = Boolean(editId);
  const [origine, setOrigine] = useState<AnnonceDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [envoi, setEnvoi] = useState<PublishProgress | null>(null);
  const [saveError, setSaveError] = useState('');
  const { user } = useAuth();
  const categories = useCategories();
  const [form, setForm] = useState<DepotForm>(EMPTY_FORM);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [etape, setEtape] = useState(0);
  const [errors, setErrors] = useState<DepotErrors>({});
  const [loaded, setLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const dirty = useRef(false);
  const latest = useRef({ form, photos, etape });
  latest.current = { form, photos, etape };

  // Modification : l'annonce enregistrée remplit le formulaire (pas de brouillon local).
  useEffect(() => {
    if (!editId) return;
    let alive = true;
    fetchPourModification(editId)
      .then((a) => {
        if (!alive) return;
        if (a.statut === 'VENDUE') return setLoadError(MODIF_MESSAGES.vendue);
        const { form: f, photos: p } = versFormulaire(a);
        setOrigine(a);
        setForm(f);
        setPhotos(p);
        setLoaded(true);
      })
      .catch((e) => {
        if (!alive) return;
        const introuvable = e instanceof ApiError && (e.status === 404 || e.status === 403 || e.status === 400);
        setLoadError(
          introuvable ? MODIF_MESSAGES.introuvable : e instanceof ApiError ? e.message : 'Chargement impossible.',
        );
      });
    return () => {
      alive = false;
    };
  }, [editId]);

  // Reprise du brouillon (onglet fermé, retour arrière depuis l'inscription…)
  useEffect(() => {
    if (edition) return;
    let alive = true;
    loadDraft().then((d) => {
      if (!alive) return;
      if (d && !isEmpty(d.form, d.photos)) {
        setForm({ ...EMPTY_FORM, ...d.form });
        setPhotos(ensurePrincipale(d.photos));
        setEtape(Math.min(Math.max(d.etape, 0), STEPS.length - 1));
        setRestored(true);
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [edition]);

  const flush = useCallback(() => {
    if (!dirty.current || edition) return;
    dirty.current = false;
    void saveDraft({ ...latest.current, aPublier: false });
  }, [edition]);

  // Sauvegarde automatique à chaque modification
  useEffect(() => {
    if (!loaded || !dirty.current) return;
    const t = setTimeout(flush, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [form, photos, etape, loaded, flush]);

  // Onglet fermé, application en arrière-plan ou navigation : on écrit tout de suite.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  const set = <K extends keyof DepotForm>(k: K, v: DepotForm[K]) => {
    dirty.current = true;
    const next = { ...form, [k]: v };
    setForm(next);
    if (errors[k]) setErrors({ ...errors, [k]: validateStep(etape, next, photos.length)[k] });
  };

  const changePhotos = (p: DraftPhoto[]) => {
    dirty.current = true;
    setPhotos(p);
    if (errors.photos) setErrors({ ...errors, photos: validateStep(1, form, p.length).photos });
  };

  const goTo = (step: number) => {
    dirty.current = true;
    setEtape(step);
    window.scrollTo?.({ top: 0 });
  };

  const showErrors = (step: number, found: DepotErrors) => {
    setErrors(found);
    const first = STEP_FIELDS[step].find((f) => found[f]);
    // Laisse React afficher l'étape avant de placer le focus
    setTimeout(() => document.getElementById(`f-${first}`)?.focus());
  };

  const next = () => {
    const found = validateStep(etape, form, photos.length);
    if (Object.keys(found).length) return showErrors(etape, found);
    setErrors({});
    goTo(etape + 1);
  };

  const back = () => {
    setErrors({});
    goTo(etape - 1);
  };

  const publish = async () => {
    const step = firstInvalidStep(form, photos.length);
    if (step !== -1) {
      goTo(step);
      return showErrors(step, validateStep(step, form, photos.length));
    }
    if (edition) return enregistrer();
    dirty.current = false;
    await saveDraft({ form, photos, etape, aPublier: true });
    // Pas de compte demandé avant ce clic (CDC Épic 2) : la création se fait maintenant.
    if (!user) navigate('/inscription', { state: { depuisDepot: true, titreAnnonce: form.titre.trim() } });
    else navigate('/publication'); // vendeur déjà connecté : envoi immédiat (US-06)
  };

  const enregistrer = async () => {
    setSaveError('');
    try {
      await enregistrerModifications(editId!, form, photos, setEnvoi);
      dirty.current = false;
      navigate('/vendeur', { state: { message: MODIF_MESSAGES.enregistree } });
    } catch (e) {
      setEnvoi(null);
      setPhotos([...photos]); // les photos reçues pendant l'essai sont notées : pas de nouvel envoi
      setSaveError(e instanceof PublishError ? e.message : 'L’enregistrement a échoué. Réessayez.');
    }
  };

  const restart = async () => {
    await clearDraft();
    dirty.current = false;
    setForm(EMPTY_FORM);
    setPhotos([]);
    setErrors({});
    setEtape(0);
    setRestored(false);
  };

  const err = (k: DepotField) =>
    errors[k] ? (
      <p className="error" id={`e-${k}`} role="alert">
        {errors[k]}
      </p>
    ) : null;
  const aria = (k: DepotField) => ({
    id: `f-${k}`,
    'aria-invalid': !!errors[k],
    'aria-describedby': errors[k] ? `e-${k}` : undefined,
  });
  const field = (k: DepotField, label: ReactNode, control: ReactNode, hint?: ReactNode) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>{label}</label>
      {control}
      {err(k) ?? (hint && <p className="hint">{hint}</p>)}
    </div>
  );
  const req = <span className="req">*</span>;
  const descLen = form.description.trim().length;

  if (edition && !loaded)
    return (
      <>
        <header className="appbar">
          <Link to="/" className="logo">
            SecondTech<span>Sn</span>
          </Link>
          <Link to="/vendeur" className="link-light-on-dark">
            Mes annonces
          </Link>
        </header>
        <main className="page">
          {loadError ? (
            <div className="empty">
              <p role="alert">{loadError}</p>
              <Link to="/vendeur" className="btn btn-primary">
                Retour à mes annonces
              </Link>
            </div>
          ) : (
            <p className="hint" role="status">
              Chargement de l’annonce…
            </p>
          )}
        </main>
      </>
    );

  const envoiLabel =
    envoi?.etape === 'photos'
      ? `Envoi des photos ${envoi.numero}/${envoi.total}…`
      : envoi
        ? 'Enregistrement…'
        : 'Enregistrer les modifications';

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
        <Link to={edition ? '/vendeur' : '/'} className="link-light-on-dark" onClick={flush}>
          {edition ? 'Annuler' : 'Fermer'}
        </Link>
      </header>

      <main className="page">
        <div className="progress" aria-label={`Étape ${etape + 1} sur ${STEPS.length}`}>
          <div className="progress-label">
            <span>
              Étape {etape + 1} sur {STEPS.length} · <strong>{STEPS[etape]}</strong>
            </span>
            <span>{edition ? 'Modifier l’annonce' : 'Déposer une annonce'}</span>
          </div>
          <div className="progress-bars" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s} className={i <= etape ? 'done' : undefined} />
            ))}
          </div>
        </div>

        {edition && (
          <div className="info-band edit-band" role="note">
            Toute modification renvoie l’annonce en modération : elle sera de nouveau visible après validation.
          </div>
        )}
        {origine?.statut === 'REJETEE' && origine.motifRejet && (
          <p className="ma-motif edit-band">Motif du refus : {origine.motifRejet}</p>
        )}
        {saveError && (
          <div className="alert" role="alert">
            {saveError}
          </div>
        )}

        {restored && (
          <div className="note" role="status">
            Brouillon retrouvé ✓ Vous pouvez continuer votre annonce.{' '}
            <button type="button" className="link-btn" onClick={restart}>
              Recommencer
            </button>
          </div>
        )}

        {etape === 0 && (
          <section aria-labelledby="t-produit">
            <h1 id="t-produit">Votre produit</h1>
            {!user && <p className="sub">Pas besoin de compte pour commencer : il sera créé au moment de publier.</p>}

            {field(
              'titre',
              <>Titre de l’annonce {req}</>,
              <input
                className="input"
                placeholder="Ex. HP EliteBook 840 G6, i5, 16 Go"
                maxLength={TITRE_MAX}
                value={form.titre}
                onChange={(e) => set('titre', e.target.value)}
                autoFocus={!restored && !edition}
                {...aria('titre')}
              />,
              `${form.titre.trim().length}/${TITRE_MAX} caractères`,
            )}

            {field(
              'categorieId',
              <>Catégorie {req}</>,
              <select
                className="input"
                value={form.categorieId}
                onChange={(e) => set('categorieId', e.target.value)}
                disabled={categories.loading && !categories.list.length}
                {...aria('categorieId')}
              >
                <option value="">{categories.loading ? 'Chargement…' : 'Choisir…'}</option>
                {categories.list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>,
              categories.error && (
                <span className="error">
                  {categories.error}{' '}
                  <button type="button" className="link-btn" onClick={categories.reload}>
                    Réessayer
                  </button>
                </span>
              ),
            )}

            <div className="field">
              <span className="label" id="l-etat">
                État {req}
              </span>
              <div
                className="chips"
                role="radiogroup"
                aria-labelledby="l-etat"
                id="f-etat"
                tabIndex={-1}
                aria-invalid={!!errors.etat}
                aria-describedby={errors.etat ? 'e-etat' : undefined}
              >
                {ETATS.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    role="radio"
                    className="chip"
                    aria-checked={form.etat === e.value}
                    onClick={() => set('etat', e.value)}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
              {err('etat')}
            </div>

            <div className="field">
              <label htmlFor="f-description">Description {req}</label>
              <textarea
                className="input"
                placeholder="Caractéristiques, état réel, accessoires fournis, raison de la vente…"
                maxLength={DESCRIPTION_MAX}
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                {...aria('description')}
              />
              <div className="counter">
                {err('description') ?? (
                  <p className="hint">
                    {DESCRIPTION_MIN} caractères minimum, {DESCRIPTION_CONSEILLEE} conseillés
                  </p>
                )}
                <span className={`count${descLen >= DESCRIPTION_MIN ? ' ok' : ''}`} aria-live="polite">
                  {descLen} car.
                </span>
              </div>
            </div>

            <details
              className="optional-block"
              open={!!(form.marque || form.anneeAchat || form.couleur || form.reference || errors.anneeAchat)}
            >
              <summary>Informations facultatives</summary>
              <div className="row">
                {field(
                  'marque',
                  'Marque',
                  <input
                    className="input"
                    placeholder="HP, Dell…"
                    maxLength={60}
                    value={form.marque}
                    onChange={(e) => set('marque', e.target.value)}
                    {...aria('marque')}
                  />,
                )}
                {field(
                  'anneeAchat',
                  'Année d’achat',
                  <input
                    className="input"
                    inputMode="numeric"
                    placeholder={String(new Date().getFullYear() - 2)}
                    maxLength={4}
                    value={form.anneeAchat}
                    onChange={(e) => set('anneeAchat', e.target.value.replace(/\D/g, ''))}
                    {...aria('anneeAchat')}
                  />,
                  `Depuis ${ANNEE_MIN}`,
                )}
              </div>
              <div className="row">
                {field(
                  'couleur',
                  'Couleur',
                  <input
                    className="input"
                    maxLength={40}
                    value={form.couleur}
                    onChange={(e) => set('couleur', e.target.value)}
                    {...aria('couleur')}
                  />,
                )}
                {field(
                  'reference',
                  'N° de série / référence',
                  <input
                    className="input"
                    maxLength={80}
                    value={form.reference}
                    onChange={(e) => set('reference', e.target.value)}
                    {...aria('reference')}
                  />,
                )}
              </div>
            </details>
          </section>
        )}

        {etape === 1 && (
          <section aria-labelledby="t-photos">
            <h1 id="t-photos">Photos</h1>
            <p className="sub">Des photos nettes, à la lumière du jour, font vendre plus vite.</p>
            <PhotoManager photos={photos} onChange={changePhotos} onBusyChange={setPreparing} error={errors.photos} />
          </section>
        )}

        {etape === 2 && (
          <section aria-labelledby="t-prix">
            <h1 id="t-prix">Prix & contact</h1>
            <p className="sub">Votre numéro n’est jamais affiché : les acheteurs vous contactent par un bouton.</p>

            {field(
              'prix',
              <>Prix {req}</>,
              <div className="suffix">
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="185 000"
                  value={formatPrix(form.prix)}
                  onChange={(e) => set('prix', e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9))}
                  {...aria('prix')}
                />
                <span aria-hidden="true">FCFA</span>
              </div>,
            )}

            <label className="switch">
              J’accepte la négociation
              <input
                type="checkbox"
                role="switch"
                checked={form.negociable}
                onChange={(e) => set('negociable', e.target.checked)}
              />
            </label>

            <div className="row">
              {field(
                'ville',
                <>Ville {req}</>,
                <select
                  className="input"
                  value={form.ville}
                  onChange={(e) => set('ville', e.target.value)}
                  {...aria('ville')}
                >
                  <option value="">Choisir…</option>
                  {VILLES.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>,
              )}
              {field(
                'quartier',
                <>Quartier {req}</>,
                <input
                  className="input"
                  placeholder="Ex. Médina"
                  maxLength={80}
                  value={form.quartier}
                  onChange={(e) => set('quartier', e.target.value)}
                  {...aria('quartier')}
                />,
              )}
            </div>

            {field(
              'telephone',
              <>Téléphone {req}</>,
              <div className="prefix">
                <span aria-hidden="true">+221</span>
                <input
                  className="input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="77 123 45 67"
                  value={form.telephone}
                  onChange={(e) => set('telephone', phoneInput(e.target.value))}
                  {...aria('telephone')}
                />
              </div>,
            )}

            {field(
              'whatsapp',
              <>
                Numéro WhatsApp <span className="optional">(si différent)</span>
              </>,
              <div className="prefix">
                <span aria-hidden="true">+221</span>
                <input
                  className="input"
                  type="tel"
                  inputMode="tel"
                  placeholder="78 123 45 67"
                  value={form.whatsapp}
                  onChange={(e) => set('whatsapp', phoneInput(e.target.value))}
                  {...aria('whatsapp')}
                />
              </div>,
            )}
          </section>
        )}
      </main>

      <div className="sticky-bar">
        <div className="actions">
          {etape > 0 && (
            <button type="button" className="btn btn-ghost" onClick={back}>
              Retour
            </button>
          )}
          {etape < STEPS.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={next} disabled={preparing}>
              Continuer
            </button>
          ) : edition ? (
            <button type="button" className="btn btn-accent" onClick={publish} disabled={!!envoi || preparing}>
              {envoiLabel}
            </button>
          ) : (
            <button type="button" className="btn btn-accent" onClick={publish}>
              Publier mon annonce
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

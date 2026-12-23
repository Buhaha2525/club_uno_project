import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useOutletContext, Outlet } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import {
  AdminAnnonce,
  AdminStats,
  ETATS_LABEL,
  fetchFile,
  fetchStats,
  Motif,
  MOTIF_MAX,
  MOTIFS,
  motifTexte,
  rejeterAnnonce,
  suivante,
  validerAnnonce,
} from '../../lib/admin';
import { ficheUrl } from '../../lib/catalogue';
import { dateLongue, ilYa, prixFcfa } from '../../lib/format';
import { Statut, STATUTS } from '../../lib/vendeur';
import { CategoriesView } from './CategoriesView';
import { VendeursView } from './VendeursView';

/** Durée d'affichage du message après une action. */
export const NOTICE_MS = 5000;

interface Ctx {
  stats: AdminStats | null;
  setStats: (f: (s: AdminStats | null) => AdminStats | null) => void;
  reloadStats: () => void;
}

const nombre = (n: number) => n.toLocaleString('fr-FR').replace(/\u202f/g, ' ');

/**
 * Back-office. Menu : Modération (US-20, avec compteur) · Annonces · Vendeurs et Catégories (US-22) ·
 * Journal (US-23).
 */
export function AdminPage() {
  const { user, signOut } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const reloadStats = useCallback(() => {
    fetchStats()
      .then(setStats)
      .catch(() => undefined); // les compteurs sont un plus : la file reste utilisable sans eux
  }, []);
  useEffect(reloadStats, [reloadStats]);

  const liens = [
    { to: '/admin', label: 'Modération', end: true, compteur: stats?.annonces.enAttente },
    { to: '/admin/annonces', label: 'Annonces' },
    { to: '/admin/vendeurs', label: 'Vendeurs' },
    { to: '/admin/categories', label: 'Catégories' },
    { to: '/admin/journal', label: 'Journal' },
  ];

  return (
    <div className="admin">
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
        <span className="admin-who">Admin · {user?.prenom}</span>
        <button type="button" className="appbar-btn" onClick={() => signOut()}>
          Déconnexion
        </button>
      </header>
      <div className="admin-body">
        <nav className="admin-nav" aria-label="Back-office">
          {liens.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className="admin-nav-link">
              {l.label}
              {l.compteur !== undefined && (
                <span className="admin-nav-count" aria-label={`${l.compteur} en attente`}>
                  {l.compteur}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <main className="admin-main">
          <Routes>
            <Route element={<Outlet context={{ stats, setStats, reloadStats } satisfies Ctx} />}>
              <Route index element={<Moderation />} />
              <Route path="annonces" element={<Consultation />} />
              <Route path="vendeurs" element={<VendeursView onChange={reloadStats} />} />
              <Route path="categories" element={<CategoriesView />} />
              <Route path="journal" element={<Prevu titre="Journal" carte="US-23" />} />
              <Route path="*" element={<Prevu titre="Page introuvable" />} />
            </Route>
          </Routes>
        </main>
      </div>
    </div>
  );
}

function Prevu({ titre, carte }: { titre: string; carte?: string }) {
  return (
    <section>
      <h1>{titre}</h1>
      <p className="sub">{carte ? `Cet écran arrive avec la carte ${carte}.` : 'Cette page n’existe pas.'}</p>
    </section>
  );
}

function Compteurs({ stats }: { stats: AdminStats | null }) {
  const cases = [
    { label: 'En attente', valeur: stats?.annonces.enAttente, accent: true },
    { label: 'Actives', valeur: stats?.annonces.actives },
    { label: 'Vendeurs inscrits', valeur: stats?.vendeurs.total },
    { label: 'Vues totales', valeur: stats?.annonces.vuesTotal },
  ];
  return (
    <dl className="admin-stats">
      {cases.map((c) => (
        <div key={c.label} className={`admin-stat${c.accent ? ' is-accent' : ''}`}>
          <dt>{c.label}</dt>
          <dd>{c.valeur === undefined ? '–' : nombre(c.valeur)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** File de modération : les plus anciennes d'abord ; Valider en 1 clic, Rejeter avec motif. */
function Moderation() {
  const { stats, setStats, reloadStats } = useOutletContext<Ctx>();
  const [file, setFile] = useState<AdminAnnonce[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [apercu, setApercu] = useState<AdminAnnonce | null>(null);
  const [rejet, setRejet] = useState<AdminAnnonce | null>(null);
  const [rejetErreur, setRejetErreur] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    setError('');
    fetchFile('EN_ATTENTE')
      .then((p) => {
        setFile(p.items);
        setTotal(p.total);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Impossible de charger la file.'));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  /** Retire l'annonce de la file ; l'aperçu passe à la suivante (US-20 : « l'annonce suivante s'affiche »). */
  const retirer = (a: AdminAnnonce, statut: Statut | null) => {
    const next = file ? suivante(file, a.id) : null;
    setFile((f) => f?.filter((x) => x.id !== a.id) ?? f);
    setTotal((n) => Math.max(0, n - 1));
    setApercu((p) => (p?.id === a.id ? next : p));
    if (statut)
      setStats(
        (s) =>
          s && {
            ...s,
            annonces: {
              ...s.annonces,
              enAttente: Math.max(0, s.annonces.enAttente - 1),
              actives: s.annonces.actives + (statut === 'ACTIVE' ? 1 : 0),
              rejetees: s.annonces.rejetees + (statut === 'REJETEE' ? 1 : 0),
            },
          },
      );
    else reloadStats();
  };

  const agir = async (a: AdminAnnonce, fn: () => Promise<{ statut: Statut; message: string }>) => {
    setBusy(a.id);
    try {
      const r = await fn();
      retirer(a, r.statut);
      setNotice(r.message);
      return true;
    } catch (e) {
      // Déjà traitée par un autre admin, ou supprimée entre-temps : elle quitte la file.
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
        retirer(a, null);
        setNotice(e.message);
        return true;
      }
      const message = e instanceof Error ? e.message : 'L’action n’a pas abouti. Réessayez.';
      if (rejet) setRejetErreur(message);
      else setNotice(message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const valider = (a: AdminAnnonce) => agir(a, () => validerAnnonce(a.id));
  const confirmerRejet = async (motif: string) => {
    if (!rejet) return;
    setRejetErreur('');
    if (await agir(rejet, () => rejeterAnnonce(rejet.id, motif))) setRejet(null);
  };

  return (
    <section aria-labelledby="t-moderation">
      <h1 id="t-moderation">Modération</h1>
      <Compteurs stats={stats} />
      <div className="admin-file-head">
        <h2>
          File d’attente{' '}
          <span className="hint">
            {file === null ? '' : `${total} annonce${total > 1 ? 's' : ''} · les plus anciennes d’abord`}
          </span>
        </h2>
        <button type="button" className="btn-mini" onClick={load}>
          Actualiser
        </button>
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}{' '}
          <button type="button" className="link-btn" onClick={load}>
            Réessayer
          </button>
        </div>
      )}
      {file === null && !error && <p className="hint">Chargement de la file…</p>}
      {file?.length === 0 && <p className="empty">Aucune annonce en attente. Tout est à jour ✓</p>}
      {file && file.length > 0 && (
        <TableAnnonces
          annonces={file}
          onApercu={setApercu}
          actions={(a) => (
            <>
              <button
                type="button"
                className="btn-mini btn-valider"
                onClick={() => valider(a)}
                disabled={busy === a.id}
                aria-label={`Valider « ${a.titre} »`}
              >
                Valider
              </button>
              <button
                type="button"
                className="btn-mini btn-rejeter"
                onClick={() => {
                  setRejetErreur('');
                  setRejet(a);
                }}
                disabled={busy === a.id}
                aria-label={`Rejeter « ${a.titre} »`}
              >
                Rejeter
              </button>
            </>
          )}
        />
      )}
      {apercu && !rejet && (
        <Apercu
          annonce={apercu}
          position={file ? `${file.findIndex((x) => x.id === apercu.id) + 1} / ${file.length}` : ''}
          onClose={() => setApercu(null)}
          actions={
            <>
              <button
                type="button"
                className="btn btn-valider"
                onClick={() => valider(apercu)}
                disabled={busy === apercu.id}
              >
                Valider
              </button>
              <button
                type="button"
                className="btn btn-rejeter"
                onClick={() => {
                  setRejetErreur('');
                  setRejet(apercu);
                }}
                disabled={busy === apercu.id}
              >
                Rejeter
              </button>
            </>
          }
        />
      )}
      {rejet && (
        <RejetDialog
          annonce={rejet}
          busy={busy === rejet.id}
          erreur={rejetErreur}
          onCancel={() => setRejet(null)}
          onConfirm={confirmerRejet}
        />
      )}
      {notice && (
        <p className="toast toast-fixed" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}

/** Annonces par statut, en consultation (aperçu sans action). */
function Consultation() {
  const [statut, setStatut] = useState<Statut>('ACTIVE');
  const [page, setPage] = useState<{ items: AdminAnnonce[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [apercu, setApercu] = useState<AdminAnnonce | null>(null);
  useEffect(() => {
    setPage(null);
    setError('');
    fetchFile(statut, 100)
      .then(setPage)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Chargement impossible.'));
  }, [statut]);
  return (
    <section aria-labelledby="t-annonces">
      <h1 id="t-annonces">Annonces</h1>
      <label className="admin-filtre">
        Statut{' '}
        <select className="input" value={statut} onChange={(e) => setStatut(e.target.value as Statut)}>
          {(Object.keys(STATUTS) as Statut[]).map((s) => (
            <option key={s} value={s}>
              {STATUTS[s].label}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!page && !error && <p className="hint">Chargement…</p>}
      {page && (
        <p className="hint">
          {page.total} annonce{page.total > 1 ? 's' : ''}
          {page.total > page.items.length ? ` (les ${page.items.length} plus récentes)` : ''}
        </p>
      )}
      {page?.items.length === 0 && <p className="empty">Aucune annonce avec ce statut.</p>}
      {page && page.items.length > 0 && <TableAnnonces annonces={page.items} onApercu={setApercu} />}
      {apercu && <Apercu annonce={apercu} onClose={() => setApercu(null)} />}
    </section>
  );
}

function TableAnnonces({
  annonces,
  onApercu,
  actions,
}: {
  annonces: AdminAnnonce[];
  onApercu: (a: AdminAnnonce) => void;
  actions?: (a: AdminAnnonce) => React.ReactNode;
}) {
  return (
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col">Annonce</th>
          <th scope="col">Catégorie</th>
          <th scope="col">Prix</th>
          <th scope="col">Vendeur</th>
          <th scope="col">{actions ? 'En attente' : 'Statut'}</th>
          {actions && <th scope="col">Décision</th>}
        </tr>
      </thead>
      <tbody>
        {annonces.map((a) => {
          const photo = a.photos[0];
          return (
            <tr
              key={a.id}
              onClick={(e) => {
                // Un clic sur la ligne ouvre l'aperçu, sauf sur les boutons de décision.
                if (!(e.target as HTMLElement).closest('button, a')) onApercu(a);
              }}
            >
              <td className="admin-cell-annonce">
                {photo ? (
                  <img src={photo.thumb} alt="" className="thumb-43" loading="lazy" />
                ) : (
                  <span className="ph-empty thumb-43" aria-hidden="true" />
                )}
                <button type="button" className="admin-titre" onClick={() => onApercu(a)}>
                  {a.titre}
                </button>
              </td>
              <td data-label="Catégorie">{a.categorie.nom}</td>
              <td data-label="Prix" className="admin-prix">
                {prixFcfa(a.prix)}
              </td>
              <td data-label="Vendeur">
                {a.vendeur.prenom} {a.vendeur.nom}
                <span className="hint"> · {a.vendeur.ville}</span>
              </td>
              <td data-label={actions ? 'En attente' : 'Statut'}>
                {actions ? (
                  <time dateTime={a.enAttenteDepuis} title={dateLongue(a.enAttenteDepuis)}>
                    {ilYa(a.enAttenteDepuis)}
                  </time>
                ) : (
                  <span className={`badge ${STATUTS[a.statut].className}`}>{STATUTS[a.statut].label}</span>
                )}
              </td>
              {actions && <td className="admin-actions">{actions(a)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Fenêtre modale : Échap ferme, le focus y entre et revient ensuite sur l'élément d'origine. */
function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const fermer = useRef(onClose);
  fermer.current = onClose;
  useEffect(() => {
    const origine = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && fermer.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      origine?.focus?.();
    };
  }, []);
  return ref;
}

function Apercu({
  annonce: a,
  position,
  onClose,
  actions,
}: {
  annonce: AdminAnnonce;
  position?: string;
  onClose: () => void;
  actions?: React.ReactNode;
}) {
  const ref = useDialog(onClose);
  const titreId = useId();
  const [photo, setPhoto] = useState(0);
  useEffect(() => setPhoto(0), [a.id]);
  const p = a.photos[photo];
  return (
    <div className="admin-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="admin-panel" role="dialog" aria-modal="true" aria-labelledby={titreId} ref={ref}>
        <div className="admin-panel-head">
          <span className="hint">{position ? `Annonce ${position}` : STATUTS[a.statut].label}</span>
          <button type="button" className="btn-mini" onClick={onClose} data-autofocus>
            Fermer
          </button>
        </div>
        <div className="admin-panel-body">
          {p ? (
            <img src={p.large} alt={`Photo ${photo + 1} sur ${a.photos.length}`} className="admin-photo" />
          ) : (
            <p className="hint">Aucune photo.</p>
          )}
          {a.photos.length > 1 && (
            <div className="admin-vignettes">
              {a.photos.map((x, i) => (
                <button
                  key={x.url}
                  type="button"
                  onClick={() => setPhoto(i)}
                  aria-label={`Voir la photo ${i + 1}`}
                  aria-current={i === photo}
                >
                  <img src={x.thumb} alt="" />
                </button>
              ))}
            </div>
          )}
          <h2 id={titreId}>{a.titre}</h2>
          <p className="admin-prix-grand">
            {prixFcfa(a.prix)} {a.negociable && <span className="badge st-attente">Négociable</span>}
          </p>
          <p className="hint">
            {ETATS_LABEL[a.etat] ?? a.etat} · {a.categorie.nom} · {a.ville}, {a.quartier}
            {a.marque && ` · ${a.marque}`}
            {a.anneeAchat && ` · acheté en ${a.anneeAchat}`}
          </p>
          <h3>Description</h3>
          <p className="admin-description">{a.description}</p>
          <h3>Vendeur</h3>
          <p>
            {a.vendeur.prenom} {a.vendeur.nom} · {a.vendeur.ville}
            <span className="hint"> · inscrit le {dateLongue(a.vendeur.membreDepuis)}</span>
            {a.vendeur.statut !== 'ACTIF' && (
              <span className="badge st-rejetee"> Compte {a.vendeur.statut.toLowerCase()}</span>
            )}
          </p>
          <p className="hint">
            Déposée le {dateLongue(a.createdAt)}
            {a.statut === 'EN_ATTENTE' && ` · en attente ${ilYa(a.enAttenteDepuis)}`}
            {a.motifRejet && ` · motif : ${a.motifRejet}`}
          </p>
          {a.statut !== 'EN_ATTENTE' && (
            <p>
              <Link to={ficheUrl(a)}>Voir la fiche publique</Link>
            </p>
          )}
        </div>
        {actions && <div className="admin-panel-actions">{actions}</div>}
      </div>
    </div>
  );
}

function RejetDialog({
  annonce,
  busy,
  erreur,
  onCancel,
  onConfirm,
}: {
  annonce: AdminAnnonce;
  busy: boolean;
  erreur: string;
  onCancel: () => void;
  onConfirm: (motif: string) => void;
}) {
  const ref = useDialog(onCancel);
  const titreId = useId();
  const [motif, setMotif] = useState<Motif | null>(null);
  const [precision, setPrecision] = useState('');
  const texte = motifTexte(motif, precision);
  const autre = motif === 'Autre';
  return (
    <div className="admin-overlay" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <form
        className="admin-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titreId}
        ref={ref as unknown as React.RefObject<HTMLFormElement>}
        onSubmit={(e) => {
          e.preventDefault();
          if (texte && !busy) onConfirm(texte);
        }}
      >
        <h2 id={titreId}>Rejeter « {annonce.titre} »</h2>
        <fieldset>
          <legend>Motif (le vendeur le verra)</legend>
          {MOTIFS.map((m, i) => (
            <label key={m} className="admin-motif">
              <input
                type="radio"
                name="motif"
                value={m}
                checked={motif === m}
                onChange={() => setMotif(m)}
                data-autofocus={i === 0 ? true : undefined}
              />
              {m}
            </label>
          ))}
        </fieldset>
        <label className="admin-precision">
          Précision {autre ? <span className="req">*</span> : <span className="optional">(facultatif)</span>}
          <textarea
            className="input"
            rows={3}
            maxLength={MOTIF_MAX - 40}
            value={precision}
            onChange={(e) => setPrecision(e.target.value)}
            placeholder={autre ? 'Expliquez au vendeur ce qui ne va pas' : 'Ex. la photo principale est floue'}
            required={autre}
          />
        </label>
        {texte && <p className="hint">Message au vendeur : « {texte} »</p>}
        {erreur && (
          <p className="error" role="alert">
            {erreur}
          </p>
        )}
        <div className="admin-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="btn btn-rejeter" disabled={!texte || busy}>
            {busy ? 'Rejet…' : 'Rejeter l’annonce'}
          </button>
        </div>
      </form>
    </div>
  );
}

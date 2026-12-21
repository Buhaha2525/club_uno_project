import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { prixFcfa } from '../lib/format';
import {
  ACTION_MESSAGES,
  ActionStatut,
  ACTIONS,
  actionsPossibles,
  changerStatut,
  compter,
  fetchMesAnnonces,
  ficheVendeur,
  filtrer,
  modifiable,
  MonAnnonce,
  ONGLETS,
  ongletDepuis,
  STATUTS,
  supprimerAnnonce,
  vuesLabel,
} from '../lib/vendeur';

const Oeil = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** Durée d'affichage du message de confirmation après une action. */
export const NOTICE_MS = 5000;

/**
 * Espace vendeur (US-17) : toutes mes annonces, leur statut, par onglet.
 * Cycle de vie (US-18) : marquer vendu, archiver, réactiver, supprimer (avec confirmation).
 */
export function VendeurPage() {
  const { user, signOut } = useAuth();
  const state = (useLocation().state ?? {}) as { bienvenue?: boolean; message?: string };
  const [params, setParams] = useSearchParams();
  const onglet = ongletDepuis(params.get('onglet'));
  const [annonces, setAnnonces] = useState<MonAnnonce[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [notice, setNotice] = useState('');
  const annuler = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (confirmId) annuler.current?.focus();
  }, [confirmId]);

  /** Lance une action sur une annonce : un seul envoi à la fois, erreur affichée sur la ligne. */
  const agir = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setRowError(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        // Supprimée ailleurs (autre appareil, admin) : on la retire de la liste.
        setAnnonces((l) => l?.filter((a) => a.id !== id) ?? l);
        setNotice(e.message);
      } else setRowError({ id, message: e instanceof Error ? e.message : ACTION_MESSAGES.echec });
    } finally {
      setBusy(null);
    }
  };

  const changer = (a: MonAnnonce, action: ActionStatut) =>
    agir(a.id, async () => {
      const r = await changerStatut(a.id, action);
      setAnnonces(
        (l) =>
          l?.map((x) =>
            x.id === a.id ? { ...x, statut: r.statut, motifRejet: r.statut === 'EN_ATTENTE' ? null : x.motifRejet } : x,
          ) ?? l,
      );
      setNotice(r.message);
    });

  const supprimer = (a: MonAnnonce) =>
    agir(a.id, async () => {
      await supprimerAnnonce(a.id);
      setConfirmId(null);
      setAnnonces((l) => l?.filter((x) => x.id !== a.id) ?? l);
      setNotice(ACTION_MESSAGES.supprimee);
    });

  const load = useCallback(() => {
    setError('');
    fetchMesAnnonces()
      .then(setAnnonces)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Impossible de charger vos annonces.'));
  }, []);
  useEffect(load, [load]);

  // L'onglet choisi (ou ouvert depuis l'adresse) reste visible dans la rangée qui défile.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [onglet.id, annonces]);

  const choisir = (id: string) => setParams(id === 'toutes' ? {} : { onglet: id }, { replace: true });
  const comptes = annonces ? compter(annonces) : null;
  const visibles = annonces ? filtrer(annonces, onglet.id) : [];

  return (
    <>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
        <button type="button" className="appbar-btn" onClick={() => signOut()}>
          Déconnexion
        </button>
      </header>
      <main className="page vendeur">
        <div className="vendeur-head">
          <div>
            <p className="sub">Bonjour {user?.prenom}</p>
            <h1>Mes annonces</h1>
          </div>
          <Link to="/deposer" className="btn btn-accent vendeur-new" aria-label="Nouvelle annonce">
            + Nouvelle<span className="hide-xs">{'\u00a0'}annonce</span>
          </Link>
        </div>
        {state.bienvenue && <p className="note">Numéro vérifié ✓ Votre compte vendeur est actif.</p>}
        {state.message && (
          <p className="note" role="status">
            {state.message}
          </p>
        )}
        <p className="info-band">Toute modification d’une annonce la renvoie en modération.</p>

        <div className="tabs" role="tablist" aria-label="Statut des annonces" ref={tabsRef}>
          {ONGLETS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="tab"
              id={`tab-${o.id}`}
              aria-selected={o.id === onglet.id}
              aria-controls="liste-annonces"
              className="tab"
              onClick={() => choisir(o.id)}
            >
              {o.label}
              {comptes && <span className="tab-count">{comptes[o.id]}</span>}
            </button>
          ))}
        </div>

        <section id="liste-annonces" role="tabpanel" aria-labelledby={`tab-${onglet.id}`}>
          {error && (
            <div className="alert" role="alert">
              {error}{' '}
              <button type="button" className="link-btn" onClick={load}>
                Réessayer
              </button>
            </div>
          )}
          {annonces === null && !error && (
            <ul className="mes-annonces" aria-busy="true" aria-label="Chargement de vos annonces">
              {[0, 1, 2].map((i) => (
                <li key={i} className="card mes-annonces-item skeleton-row" />
              ))}
            </ul>
          )}
          {annonces?.length === 0 && (
            <div className="empty">
              <p>Vous n’avez pas encore d’annonce.</p>
              <Link to="/deposer" className="btn btn-primary">
                Déposer une annonce
              </Link>
            </div>
          )}
          {annonces && annonces.length > 0 && visibles.length === 0 && (
            <p className="empty">Aucune annonce « {onglet.label.toLowerCase()} ».</p>
          )}
          <ul className="mes-annonces">
            {visibles.map((a) => (
              <li key={a.id} className="card mes-annonces-item">
                {(a.thumb ?? a.photo) ? (
                  <img src={(a.thumb ?? a.photo)!} alt="" className="thumb-43" loading="lazy" />
                ) : (
                  <span className="ph-empty thumb-43" aria-hidden="true" />
                )}
                <div className="ma-corps">
                  <p className="ma-titre">{a.titre}</p>
                  <p className="ma-prix">{prixFcfa(a.prix)}</p>
                  <p className="ma-meta">
                    <span className={`badge ${STATUTS[a.statut].className}`}>{STATUTS[a.statut].label}</span>
                    <span className="ma-vues">
                      <Oeil /> {vuesLabel(a.vues)}
                    </span>
                  </p>
                  {a.statut === 'REJETEE' && a.motifRejet && <p className="ma-motif">Motif : {a.motifRejet}</p>}
                </div>
                {rowError?.id === a.id && (
                  <p className="ma-erreur" role="alert">
                    {rowError.message}
                  </p>
                )}
                {confirmId === a.id ? (
                  <div className="ma-confirm" role="group" aria-labelledby={`conf-${a.id}`}>
                    <p id={`conf-${a.id}`}>
                      Supprimer définitivement cette annonce et ses photos ? Cette action est irréversible.
                    </p>
                    <div className="ma-actions">
                      <button
                        type="button"
                        className="btn-mini btn-danger"
                        onClick={() => supprimer(a)}
                        disabled={busy === a.id}
                      >
                        {busy === a.id ? 'Suppression…' : 'Confirmer la suppression'}
                      </button>
                      <button
                        type="button"
                        className="btn-mini"
                        ref={annuler}
                        onClick={() => setConfirmId(null)}
                        disabled={busy === a.id}
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ma-actions">
                    <Link to={ficheVendeur(a)} className="btn-mini">
                      Voir la fiche
                    </Link>
                    {modifiable(a) && (
                      <Link to={`/modifier/${a.id}`} className="btn-mini">
                        Modifier
                      </Link>
                    )}
                    {actionsPossibles(a.statut).map((action) => (
                      <button
                        key={action}
                        type="button"
                        className="btn-mini"
                        onClick={() => changer(a, action)}
                        disabled={busy === a.id}
                      >
                        {ACTIONS[action].label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="btn-mini btn-mini-danger"
                      onClick={() => {
                        setRowError(null);
                        setConfirmId(a.id);
                      }}
                      disabled={busy === a.id}
                      aria-label={`Supprimer « ${a.titre} »`}
                    >
                      Supprimer
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        {notice && (
          <p className="toast toast-fixed" role="status">
            {notice}
          </p>
        )}
      </main>
    </>
  );
}

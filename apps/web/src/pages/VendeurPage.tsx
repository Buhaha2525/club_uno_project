import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { prixFcfa } from '../lib/format';
import {
  compter,
  fetchMesAnnonces,
  ficheVendeur,
  filtrer,
  modifiable,
  MonAnnonce,
  ONGLETS,
  ongletDepuis,
  STATUTS,
  vuesLabel,
} from '../lib/vendeur';

const Oeil = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** Espace vendeur (US-17) : toutes mes annonces, leur statut, par onglet. Actions de statut : US-18. */
export function VendeurPage() {
  const { user, signOut } = useAuth();
  const state = (useLocation().state ?? {}) as { bienvenue?: boolean; message?: string };
  const [params, setParams] = useSearchParams();
  const onglet = ongletDepuis(params.get('onglet'));
  const [annonces, setAnnonces] = useState<MonAnnonce[] | null>(null);
  const [error, setError] = useState('');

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
                  <div className="ma-actions">
                    <Link to={ficheVendeur(a)} className="btn-mini">
                      Voir la fiche
                    </Link>
                    {modifiable(a) && (
                      <Link to={`/modifier/${a.id}`} className="btn-mini">
                        Modifier
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}

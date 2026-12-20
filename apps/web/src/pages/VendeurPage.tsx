import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { formatPrix } from '../lib/annonce';

interface MonAnnonce {
  id: string;
  titre: string;
  prix: number;
  statut: 'EN_ATTENTE' | 'ACTIVE' | 'VENDUE' | 'ARCHIVEE' | 'REJETEE';
  motifRejet: string | null;
  photo: string | null;
  /** Vignette 4:3 de la photo principale (US-08) */
  thumb?: string | null;
  nbPhotos: number;
}

const STATUTS: Record<MonAnnonce['statut'], { label: string; className: string }> = {
  EN_ATTENTE: { label: 'En attente', className: 'st-attente' },
  ACTIVE: { label: 'Active', className: 'st-active' },
  VENDUE: { label: 'Vendue', className: 'st-vendue' },
  ARCHIVEE: { label: 'Archivée', className: 'st-archivee' },
  REJETEE: { label: 'Rejetée', className: 'st-rejetee' },
};

/** Espace vendeur : mes annonces et leur statut (onglets et actions : US-17, US-18). */
export function VendeurPage() {
  const { user, signOut } = useAuth();
  const state = (useLocation().state ?? {}) as { bienvenue?: boolean; message?: string };
  const [annonces, setAnnonces] = useState<MonAnnonce[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<MonAnnonce[]>('/vendeur/annonces')
      .then(setAnnonces)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Impossible de charger vos annonces.'));
  }, []);

  return (
    <>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
        <button type="button" className="appbar-btn" onClick={() => signOut()}>
          Se déconnecter
        </button>
      </header>
      <main className="page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <p className="sub" style={{ margin: 0 }}>
              Bonjour {user?.prenom}
            </p>
            <h1>Mes annonces</h1>
          </div>
          <Link to="/deposer" className="btn btn-primary" style={{ width: 'auto', minHeight: 42, padding: '0 14px' }}>
            + Nouvelle
          </Link>
        </div>
        {state.bienvenue && <p className="note">Numéro vérifié ✓ Votre compte vendeur est actif.</p>}
        {state.message && (
          <p className="note" role="status">
            {state.message}
          </p>
        )}
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        {annonces === null && !error && <p className="hint">Chargement…</p>}
        {annonces?.length === 0 && (
          <p className="sub">
            Vous n’avez pas encore d’annonce. <Link to="/deposer">Déposer une annonce</Link>
          </p>
        )}
        <ul className="mes-annonces">
          {annonces?.map((a) => (
            <li key={a.id} className="card mes-annonces-item">
              {(a.thumb ?? a.photo) ? (
                <img src={(a.thumb ?? a.photo)!} alt="" className="thumb-43" loading="lazy" />
              ) : (
                <span className="ph-empty thumb-43" aria-hidden="true" />
              )}
              <div style={{ minWidth: 0 }}>
                <p className="ma-titre">{a.titre}</p>
                <p className="ma-prix">{formatPrix(String(a.prix))} FCFA</p>
                <p>
                  <span className={`badge ${STATUTS[a.statut].className}`}>{STATUTS[a.statut].label}</span>{' '}
                  <span className="hint">{a.nbPhotos} photo(s)</span>
                </p>
                {a.motifRejet && <p className="err">Motif : {a.motifRejet}</p>}
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

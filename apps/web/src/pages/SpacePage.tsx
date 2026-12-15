import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

/** Espaces protégés (vendeur US-17, admin US-24) : pour l'instant un accueil avec déconnexion. */
export function SpacePage({ titre, carte }: { titre: string; carte: string }) {
  const { user, signOut } = useAuth();
  const state = (useLocation().state ?? {}) as { bienvenue?: boolean };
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
        <h1>{titre}</h1>
        {state.bienvenue && <p className="note">Numéro vérifié ✓ Votre compte vendeur est actif.</p>}
        <p className="sub">Bonjour {user?.prenom} 👋</p>
        <p className="hint">Contenu prévu dans la carte {carte}.</p>
      </main>
    </>
  );
}

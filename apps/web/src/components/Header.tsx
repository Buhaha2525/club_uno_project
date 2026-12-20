import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { HOME_BY_ROLE } from '../auth/messages';

/**
 * Barre verte du site public (US-10) : logo, bouton orange « Déposer une annonce » toujours visible,
 * accès au compte. Reste en haut de l'écran pendant le défilement.
 */
export function Header() {
  const { user } = useAuth();
  return (
    <header className="appbar site-header">
      <Link to="/" className="logo" aria-label="SecondTech Sn, accueil">
        SecondTech<span>Sn</span>
      </Link>
      <Link to="/deposer" className="btn-deposer">
        Déposer une annonce
      </Link>
      <Link
        to={user ? HOME_BY_ROLE[user.role] : '/connexion'}
        className="header-account"
        aria-label={user ? 'Mon espace' : 'Se connecter'}
        title={user ? 'Mon espace' : 'Se connecter'}
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
        </svg>
      </Link>
    </header>
  );
}

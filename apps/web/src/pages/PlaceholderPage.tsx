import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { HOME_BY_ROLE } from '../auth/messages';

/** Pages prévues dans les prochaines cartes Trello (catalogue US-10…). */
export function PlaceholderPage({ titre, carte }: { titre: string; carte: string }) {
  const { user } = useAuth();
  return (
    <>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
        {user ? <Link to={HOME_BY_ROLE[user.role]}>Mon espace</Link> : <Link to="/connexion">Se connecter</Link>}
      </header>
      <main className="page">
        <h1>{titre}</h1>
        <p className="sub">Écran prévu dans la carte {carte}.</p>
        <p>
          <Link to="/deposer" className="btn btn-accent">
            Déposer une annonce
          </Link>
        </p>
        {!user && <Link to="/inscription">Créer un compte vendeur</Link>}
      </main>
    </>
  );
}

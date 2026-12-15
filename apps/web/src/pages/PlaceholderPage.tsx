import { Link, useLocation } from 'react-router-dom';

/** Pages prévues dans les prochaines cartes Trello (catalogue US-10, vérification US-02, connexion US-03). */
export function PlaceholderPage({ titre, carte }: { titre: string; carte: string }) {
  const state = (useLocation().state ?? {}) as { telephoneMasque?: string; bienvenue?: boolean };
  return (
    <>
      <header className="appbar">
        <Link to="/" className="logo">
          SecondTech<span>Sn</span>
        </Link>
      </header>
      <main className="page">
        <h1>{titre}</h1>
        {state.bienvenue && <p className="note">Numéro vérifié ✓ Votre compte vendeur est actif.</p>}
        <p className="sub">Écran prévu dans la carte {carte}.</p>
        <Link to="/inscription">Créer un compte vendeur</Link>
      </main>
    </>
  );
}

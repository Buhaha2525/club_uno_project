import { Link } from 'react-router-dom';
import { AnnonceCard as Card, etatLabel, ficheUrl, ilYa, prixFcfa } from '../lib/catalogue';

/** Carte du catalogue (US-10) : photo 4:3, état, titre sur 2 lignes, prix en vert, ville et ancienneté. */
export function AnnonceCard({ annonce, now, eager = false }: { annonce: Card; now?: Date; eager?: boolean }) {
  return (
    <li className="annonce-card">
      <Link to={ficheUrl(annonce)} className="annonce-card-link">
        <div className="annonce-card-photo">
          {annonce.thumb ? (
            <img
              src={annonce.thumb}
              alt=""
              width={480}
              height={360}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={eager ? 'high' : 'auto'}
            />
          ) : (
            <span className="annonce-card-nophoto" aria-hidden="true" />
          )}
          <span className={`etat-badge etat-${annonce.etat.toLowerCase()}`}>{etatLabel(annonce.etat)}</span>
        </div>
        <div className="annonce-card-body">
          <h2 className="annonce-card-titre">{annonce.titre}</h2>
          <p className="annonce-card-prix">{prixFcfa(annonce.prix)}</p>
          <p className="annonce-card-meta">
            {annonce.ville} · <time dateTime={annonce.publieeLe}>{ilYa(annonce.publieeLe, now)}</time>
          </p>
        </div>
      </Link>
    </li>
  );
}

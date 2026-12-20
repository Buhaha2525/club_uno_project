import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Gallery } from '../components/Gallery';
import { Header } from '../components/Header';
import { etatLabel } from '../lib/catalogue';
import { AnnoncePublique, fetchFiche, idFromRef, STATUT_APERCU } from '../lib/fiche';
import { dateLongue, ilYa, membreDepuis, prixFcfa } from '../lib/format';

type State =
  | { status: 'loading' }
  | { status: 'ok'; annonce: AnnoncePublique }
  | { status: 'notfound' }
  | { status: 'error'; message: string };

const SITE = 'SecondTech Sn';

/**
 * Fiche produit publique (US-14), adresse /annonce/<slug>-<id>, sans compte.
 * Blocs : visuels, infos, description, caractéristiques, vendeur, contact (barre fixe, US-15).
 */
export function FichePage() {
  const { ref = '' } = useParams();
  const id = idFromRef(ref);
  const navigate = useNavigate();
  const [state, setState] = useState<State>(id ? { status: 'loading' } : { status: 'notfound' });
  const [reload, setReload] = useState(0);
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    if (!id) return setState({ status: 'notfound' });
    let alive = true;
    setState({ status: 'loading' });
    fetchFiche(id)
      .then((annonce) => {
        if (!alive) return;
        setState({ status: 'ok', annonce });
        // Titre modifié depuis le partage du lien : on passe à l'adresse à jour, sans casser l'ancienne.
        const canonique = `${annonce.slug}-${annonce.id}`;
        if (ref !== canonique) navigate(`/annonce/${canonique}`, { replace: true });
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 404) setState({ status: 'notfound' });
        else
          setState({
            status: 'error',
            message:
              e instanceof ApiError && e.status !== 0
                ? e.message
                : 'Impossible de charger l’annonce. Vérifiez votre connexion.',
          });
      });
    return () => {
      alive = false;
    };
  }, [id, ref, navigate, reload]);

  // Titre de l'onglet = titre + prix (référencement et partage).
  useEffect(() => {
    const before = document.title;
    if (state.status === 'ok') document.title = `${state.annonce.titre} – ${prixFcfa(state.annonce.prix)} | ${SITE}`;
    if (state.status === 'notfound') document.title = `Annonce introuvable | ${SITE}`;
    return () => {
      document.title = before;
    };
  }, [state]);

  const retour = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  if (state.status === 'notfound')
    return (
      <>
        <Header />
        <main className="page empty">
          <h1>Annonce introuvable</h1>
          <p>Elle a peut-être été retirée par le vendeur, ou l’adresse est incomplète.</p>
          <Link to="/" className="btn btn-primary" style={{ width: 'auto', padding: '12px 18px' }}>
            Voir les annonces
          </Link>
        </main>
      </>
    );

  if (state.status !== 'ok')
    return (
      <>
        <Header />
        <main className="page">
          {state.status === 'loading' ? (
            <div className="fiche-skeleton" aria-busy="true" aria-label="Chargement de l’annonce">
              <div />
              <span />
              <span />
            </div>
          ) : (
            <div className="alert" role="alert">
              {state.message}{' '}
              <button type="button" className="link-btn" onClick={() => setReload((r) => r + 1)}>
                Réessayer
              </button>
            </div>
          )}
        </main>
      </>
    );

  const a = state.annonce;
  const vendue = a.statut === 'VENDUE';
  const partager = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: a.titre, text: `${a.titre} – ${prixFcfa(a.prix)}`, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopie(true);
    setTimeout(() => setCopie(false), 2500);
  };
  const caracteristiques = [
    ['Marque', a.marque],
    ['Année d’achat', a.anneeAchat?.toString()],
    ['Couleur', a.couleur],
    ['Référence', a.reference],
  ].filter((c): c is [string, string] => Boolean(c[1]));

  return (
    <>
      <Header />
      {a.apercu && (
        <p className="apercu-band" role="status">
          {STATUT_APERCU[a.statut]}
        </p>
      )}
      <main className={`fiche${vendue ? ' is-vendue' : ''}`}>
        <div className="fiche-visuels">
          <Gallery
            photos={a.photos}
            titre={a.titre}
            vendue={vendue}
            overlay={
              <div className="gallery-actions">
                <button type="button" className="round-btn" onClick={retour} aria-label="Retour">
                  ←
                </button>
                <button type="button" className="round-btn" onClick={partager} aria-label="Partager l’annonce">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
                  </svg>
                </button>
              </div>
            }
          />
          {copie && (
            <p className="toast" role="status">
              Lien copié
            </p>
          )}
        </div>

        <div className="fiche-infos">
          <section aria-label="Informations principales" className="fiche-bloc">
            <h1 className="fiche-titre">{a.titre}</h1>
            <p className="fiche-prix">
              {vendue ? <s aria-label={`Prix : ${prixFcfa(a.prix)}, vendu`}>{prixFcfa(a.prix)}</s> : prixFcfa(a.prix)}
              {a.negociable && !vendue && <span className="tag-nego">Négociable</span>}
              {vendue && <span className="tag-vendu">Vendu</span>}
            </p>
            <ul className="fiche-meta">
              <li>
                <span className={`etat-badge-inline etat-${a.etat.toLowerCase()}`}>{etatLabel(a.etat)}</span>
              </li>
              <li>
                <Link to={`/?categorie=${a.categorie.slug}`}>{a.categorie.nom}</Link>
              </li>
              <li>
                {a.ville} · {a.quartier}
              </li>
              {a.publieeLe && (
                <li>
                  Publiée {ilYa(a.publieeLe)} <span className="sr-only">({dateLongue(a.publieeLe)})</span>
                </li>
              )}
            </ul>
          </section>

          <section className="fiche-bloc" aria-labelledby="h-desc">
            <h2 id="h-desc">Description</h2>
            <p className="fiche-description">{a.description}</p>
          </section>

          {caracteristiques.length > 0 && (
            <section className="fiche-bloc" aria-labelledby="h-carac">
              <h2 id="h-carac">Caractéristiques</h2>
              <dl className="fiche-carac">
                {caracteristiques.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section className="fiche-bloc vendeur" aria-labelledby="h-vendeur">
            <h2 id="h-vendeur">Vendeur</h2>
            <div className="vendeur-row">
              <span className="avatar" aria-hidden="true">
                {a.vendeur.prenom.charAt(0).toUpperCase()}
              </span>
              <div>
                <p className="vendeur-nom">{a.vendeur.prenom}</p>
                <p className="hint">
                  {a.vendeur.ville} · {membreDepuis(a.vendeur.membreDepuis)}
                </p>
                <p className="hint">
                  {a.vendeur.annoncesActives} annonce{a.vendeur.annoncesActives > 1 ? 's' : ''} en ligne
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      {!a.apercu && (
        <div className="contact-bar">
          {vendue ? (
            <p className="contact-vendu">
              Ce produit n’est plus disponible.{' '}
              <Link to={`/?categorie=${a.categorie.slug}`}>Voir des annonces similaires</Link>
            </p>
          ) : (
            <>
              {/* US-15 : POST /annonces/:id/contact ouvrira WhatsApp ou le clavier d'appel. */}
              <button type="button" className="btn btn-whatsapp" disabled aria-describedby="contact-bientot">
                WhatsApp
              </button>
              <button type="button" className="btn btn-ghost" disabled aria-describedby="contact-bientot">
                Appeler
              </button>
              <span id="contact-bientot" className="sr-only">
                Contact disponible prochainement
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}

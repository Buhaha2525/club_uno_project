import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Gallery } from '../components/Gallery';
import { Header } from '../components/Header';
import { etatLabel } from '../lib/catalogue';
import { Canal, demanderContact, ouvrir } from '../lib/contact';
import { AnnoncePublique, compterVue, fetchFiche, idFromRef, partageUrl, STATUT_APERCU } from '../lib/fiche';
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
  const [contact, setContact] = useState<{ canal: Canal | null; erreur: string }>({ canal: null, erreur: '' });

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

  // Vue (US-19) : une fiche en ligne affichée à un acheteur. Une fois par page, même si l'adresse est corrigée ;
  // l'API ne compte ni le vendeur, ni un admin, ni deux fois le même visiteur sur 24 h.
  const vueId =
    state.status === 'ok' && state.annonce.statut === 'ACTIVE' && !state.annonce.apercu ? state.annonce.id : null;
  const vuesEnvoyees = useRef(new Set<string>());
  useEffect(() => {
    if (!vueId || vuesEnvoyees.current.has(vueId)) return;
    vuesEnvoyees.current.add(vueId);
    void compterVue(vueId);
  }, [vueId]);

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
    // Lien avec aperçu (photo + titre + prix) dans WhatsApp, Facebook, SMS… (US-16)
    const url = partageUrl(a.id);
    if (navigator.share) {
      await navigator.share({ title: a.titre, text: `${a.titre} – ${prixFcfa(a.prix)}`, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopie(true);
    setTimeout(() => setCopie(false), 2500);
  };
  const contacter = async (canal: Canal) => {
    setContact({ canal, erreur: '' });
    try {
      const { url } = await demanderContact(a.id, canal);
      setContact({ canal: null, erreur: '' });
      ouvrir(url);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Vendue entre-temps : la fiche se met à jour.
        setState({ status: 'ok', annonce: { ...a, statut: 'VENDUE' } });
        setContact({ canal: null, erreur: '' });
        return;
      }
      if (e instanceof ApiError && e.status === 404) return setState({ status: 'notfound' });
      setContact({
        canal: null,
        erreur:
          e instanceof ApiError && e.status !== 0
            ? e.message
            : 'Connexion impossible. Vérifiez votre connexion et réessayez.',
      });
    }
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
              {contact.erreur && (
                <p className="contact-erreur" role="alert">
                  {contact.erreur}
                </p>
              )}
              <button
                type="button"
                className="btn btn-whatsapp"
                onClick={() => contacter('whatsapp')}
                disabled={contact.canal !== null}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                  <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3 1 2.6 1.1 2.8.1.2 1.9 2.9 4.6 4 1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
                </svg>
                {contact.canal === 'whatsapp' ? 'Ouverture…' : 'Contacter sur WhatsApp'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-appel"
                onClick={() => contacter('appel')}
                disabled={contact.canal !== null}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />
                </svg>
                {contact.canal === 'appel' ? 'Ouverture…' : 'Appeler'}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

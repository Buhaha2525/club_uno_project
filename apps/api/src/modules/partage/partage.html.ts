import { EtatProduit } from '../../common/enums';
import { AnnoncePubliqueDto } from '../annonces/dto/annonce-response.dto';

/**
 * Page de partage (US-16) : WhatsApp, Facebook, etc. ne lancent pas le JavaScript du site, ils lisent
 * seulement les balises Open Graph du HTML. Cette page les fournit, puis renvoie les personnes vers la fiche.
 */

export const OG_IMAGE = { width: 1200, height: 630, transformation: 'c_fill,g_auto,w_1200,h_630/f_jpg,q_auto' };

const ETATS: Record<EtatProduit, string> = {
  NEUF: 'Neuf',
  TRES_BON_ETAT: 'Très bon état',
  BON_ETAT: 'Bon état',
  FONCTIONNEL: 'Fonctionnel',
  POUR_PIECES: 'Pour pièces',
};

/** Échappe le texte venant des vendeurs avant de l'écrire dans le HTML. */
export const html = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const prixFcfa = (prix: number) => `${String(Math.round(prix)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

/**
 * Photo Cloudinary recadrée en 1200×630, en JPEG (format lu par tous les aperçus, poids réduit).
 * Les transformations déjà présentes (vignette, grande taille…) sont remplacées. URL locale : inchangée.
 */
export function ogImage(url: string): string {
  const m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?:[^/]+\/)*?(v\d+\/.+)$/.exec(url);
  return m ? `${m[1]}${OG_IMAGE.transformation}/${m[2]}` : url;
}

/** Description courte : état · ville · début de la description (aperçus limités à ~2 lignes). */
export function ogDescription(
  a: Pick<AnnoncePubliqueDto, 'etat' | 'ville' | 'description' | 'statut' | 'negociable'>,
): string {
  const texte = a.description.replace(/\s+/g, ' ').trim();
  const debut = texte.length > 140 ? `${texte.slice(0, 137).trimEnd()}…` : texte;
  const tete = [
    a.statut === 'VENDUE' ? 'Vendu' : null,
    ETATS[a.etat],
    a.ville,
    a.negociable && a.statut !== 'VENDUE' ? 'Prix négociable' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return `${tete} — ${debut}`;
}

export function pagePartage(a: AnnoncePubliqueDto, ficheUrl: string, partageUrl: string): string {
  const titre = `${a.statut === 'VENDUE' ? 'VENDU – ' : ''}${a.titre} – ${prixFcfa(a.prix)}`;
  const desc = ogDescription(a);
  const photo = a.photos[0]?.url;
  const og = photo ? ogImage(photo) : null;
  // Dimensions annoncées seulement si Cloudinary recadre vraiment en 1200×630 (en local, photo telle quelle).
  const recadree = og !== null && og !== photo;
  const image = og
    ? [
        `<meta property="og:image" content="${html(og)}" />`,
        `<meta property="og:image:secure_url" content="${html(og)}" />`,
        recadree ? `<meta property="og:image:type" content="image/jpeg" />` : '',
        recadree ? `<meta property="og:image:width" content="${OG_IMAGE.width}" />` : '',
        recadree ? `<meta property="og:image:height" content="${OG_IMAGE.height}" />` : '',
        `<meta property="og:image:alt" content="${html(a.titre)}" />`,
        `<meta name="twitter:image" content="${html(og)}" />`,
      ]
        .filter(Boolean)
        .join('\n    ')
    : '';
  // og:url = cette page : les robots (Facebook notamment) relisent og:url ; la fiche du site, elle, n'a pas ces balises.
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${html(titre)} | SecondTech Sn</title>
    <meta name="description" content="${html(desc)}" />
    <meta property="og:type" content="product" />
    <meta property="og:site_name" content="SecondTech Sn" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:title" content="${html(titre)}" />
    <meta property="og:description" content="${html(desc)}" />
    <meta property="og:url" content="${html(partageUrl)}" />
    <meta property="product:price:amount" content="${Math.round(a.prix)}" />
    <meta property="product:price:currency" content="XOF" />
    ${image}
    <meta name="twitter:card" content="${photo ? 'summary_large_image' : 'summary'}" />
    <meta name="twitter:title" content="${html(titre)}" />
    <meta name="twitter:description" content="${html(desc)}" />
    <meta http-equiv="refresh" content="0;url=${html(ficheUrl)}" />
  </head>
  <body style="font-family: system-ui, sans-serif; padding: 24px">
    <p>Ouverture de l’annonce… <a href="${html(ficheUrl)}">${html(a.titre)}</a></p>
    <script>location.replace(${JSON.stringify(ficheUrl).replace(/</g, '\\u003c')});</script>
  </body>
</html>
`;
}

export function pageIntrouvable(siteUrl: string): string {
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Annonce introuvable | SecondTech Sn</title>
    <meta name="robots" content="noindex" />
    <meta property="og:site_name" content="SecondTech Sn" />
    <meta property="og:title" content="Annonce introuvable – SecondTech Sn" />
    <meta property="og:description" content="Matériel informatique neuf et d’occasion au Sénégal." />
    <meta http-equiv="refresh" content="3;url=${html(siteUrl)}/" />
  </head>
  <body style="font-family: system-ui, sans-serif; padding: 24px">
    <p>Cette annonce n’existe plus. <a href="${html(siteUrl)}/">Voir les annonces de SecondTech Sn</a></p>
  </body>
</html>
`;
}

/**
 * Mise en forme des photos pour l'affichage (US-08).
 * Vignette du catalogue : 4:3, recadrée automatiquement par Cloudinary sur le sujet de la photo
 * (g_auto), 480 px de large. Une photo en portrait devient ainsi une vignette 4:3 sans bandes.
 */
export const THUMB_TRANSFORMATION = 'c_fill,g_auto,ar_4:3,w_480';

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

/**
 * URL de la vignette 4:3. Pour Cloudinary, la transformation est ajoutée devant celles déjà présentes
 * (f_auto,q_auto). En stockage local (développement), l'URL d'origine : le site recadre en CSS.
 */
export function thumb(url: string): string;
export function thumb(url: string | null): string | null;
export function thumb(url: string | null): string | null {
  if (!url) return null;
  const m = CLOUDINARY_UPLOAD.exec(url);
  if (!m || m[2].startsWith(`${THUMB_TRANSFORMATION}/`)) return url;
  return `${m[1]}${THUMB_TRANSFORMATION}/${m[2]}`;
}

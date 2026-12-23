/**
 * Textes des notifications de modération (US-21).
 *
 * SMS : 160 caractères = 1 SMS facturé, à condition de rester dans l'alphabet GSM 03.38. Un seul
 * caractère hors de cet alphabet (« », ’, …, ê, ç…) fait passer tout le message en Unicode : 70
 * caractères par SMS, donc 3 SMS facturés au lieu d'un. Les textes sont donc convertis (versGsm),
 * et leur longueur comptée comme le fait l'opérateur (longueurGsm).
 */
import { AnnonceModeree } from '../../common/events/domain-events';

export const SMS_MAX = 160;
export const TITRE_SMS_MAX = 40;

const GSM_BASE =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
/** Caractères étendus : comptent pour 2 */
const GSM_ETENDU = '^{}\\[~]|€';
const GSM = new Set([...GSM_BASE, ...GSM_ETENDU]);

const REMPLACEMENTS: Record<string, string> = {
  '«': '"',
  '»': '"',
  '“': '"',
  '”': '"',
  '„': '"',
  '‘': "'",
  '’': "'",
  '…': '...',
  '–': '-',
  '—': '-',
  '\u00a0': ' ',
  '\u202f': ' ',
  œ: 'oe',
  Œ: 'OE',
  ç: 'c',
};

/** Texte converti dans l'alphabet GSM : ponctuation française remplacée, accents absents retirés. */
export function versGsm(texte: string): string {
  let out = '';
  // Guillemets français : les espaces intérieures partent avec eux (« Écran » → "Écran").
  const t = texte.replace(/«[\s\u00a0\u202f]*/g, '"').replace(/[\s\u00a0\u202f]*»/g, '"');
  for (const c of t) {
    if (GSM.has(c)) out += c;
    else if (REMPLACEMENTS[c] !== undefined) out += REMPLACEMENTS[c];
    else {
      const sansAccent = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      out += [...sansAccent].every((x) => GSM.has(x)) ? sansAccent : '?';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Longueur facturée d'un texte GSM (caractères étendus comptés 2). */
export const longueurGsm = (texte: string) => [...texte].reduce((n, c) => n + (GSM_ETENDU.includes(c) ? 2 : 1), 0);

/** Coupe à `max` caractères en terminant par « ... ». */
export function tronquer(texte: string, max: number): string {
  if (texte.length <= max) return texte;
  return `${texte.slice(0, Math.max(0, max - 3)).trimEnd()}...`;
}

/** Lien court vers la fiche : /annonce/<id> (le site retrouve l'adresse complète avec le titre). */
export const lienAnnonce = (site: string, id: string) => `${site}/annonce/${id}`;

/**
 * Ajuste pour tenir en 160 caractères GSM : titre limité à 40, puis raccourci jusqu'à 20 ; ensuite le
 * motif (le plus utile au vendeur, gardé le plus longtemps) ; en dernier recours le titre jusqu'à 10.
 */
function ajuster(gabarit: (titre: string, motif: string) => string, titre: string, motif = ''): string {
  // Le titre est entre guillemets dans le SMS : ses propres guillemets deviennent des apostrophes.
  let t = tronquer(versGsm(titre).replace(/"/g, "'"), TITRE_SMS_MAX);
  let m = versGsm(motif).replace(/[.\s]+$/, '');
  const trop = () => longueurGsm(gabarit(t, m)) > SMS_MAX;
  while (trop() && t.length > 20) t = tronquer(t, t.length - 4);
  while (trop() && m.length > 20) m = tronquer(m, m.length - 4);
  while (trop() && t.length > 10) t = tronquer(t, t.length - 4);
  return gabarit(t, m);
}

export function smsModeration(e: AnnonceModeree, site: string): string {
  return e.decision === 'VALIDEE'
    ? ajuster((t) => `SecondTech Sn : votre annonce "${t}" est en ligne. ${lienAnnonce(site, e.annonceId)}`, e.titre)
    : ajuster(
        (t, m) =>
          `SecondTech Sn : votre annonce "${t}" a été refusée. Motif : ${m}${m.endsWith('...') ? '' : '.'} Modifiez-la depuis votre espace vendeur.`,
        e.titre,
        e.motif ?? '',
      );
}

export interface Email {
  to: string;
  sujet: string;
  texte: string;
  html: string;
}

const echapper = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Même contenu que le SMS, avec « Bonjour <prénom>, », le titre et le motif complets. */
export function emailModeration(e: AnnonceModeree, site: string): Email | null {
  if (!e.vendeur.email) return null;
  const valide = e.decision === 'VALIDEE';
  const lien = valide ? lienAnnonce(site, e.annonceId) : `${site}/vendeur`;
  const lignes = valide
    ? [`Votre annonce « ${e.titre} » est en ligne : les acheteurs peuvent la voir et vous contacter.`]
    : [
        `Votre annonce « ${e.titre} » a été refusée.`,
        `Motif : ${e.motif}`,
        'Modifiez-la depuis votre espace vendeur : elle repassera en modération.',
      ];
  const bouton = valide ? 'Voir mon annonce' : 'Modifier mon annonce';
  return {
    to: e.vendeur.email,
    sujet: valide ? `Votre annonce est en ligne : ${e.titre}` : `Votre annonce a été refusée : ${e.titre}`,
    texte: [
      `Bonjour ${e.vendeur.prenom},`,
      '',
      ...lignes,
      '',
      `${bouton} : ${lien}`,
      '',
      'L’équipe SecondTech Sn',
    ].join('\n'),
    html: [
      `<p>Bonjour ${echapper(e.vendeur.prenom)},</p>`,
      ...lignes.map((l) => `<p>${echapper(l)}</p>`),
      `<p><a href="${echapper(lien)}" style="display:inline-block;background:#1a6b4a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${bouton}</a></p>`,
      '<p>L’équipe SecondTech Sn</p>',
    ].join('\n'),
  };
}

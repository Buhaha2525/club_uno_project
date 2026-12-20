/**
 * Recherche par mot-clé (US-12) : titre + description, sans majuscules ni accents, tolérante aux fautes.
 *
 * Chaque mot de la recherche doit être trouvé dans l'annonce :
 * - exactement (« contient ») dans le titre ou la description — index idx_annonces_recherche ;
 * - ou, pour les mots de 4 lettres et plus, approximativement dans le titre :
 *   strict_word_similarity ≥ SEUIL_SIMILARITE (pg_trgm, opérateur <<%) — index idx_annonces_trgm.
 * Les annonces où les mots sont trouvés exactement passent en premier.
 *
 * Réglage sur un jeu d'essai (docs/recherche-seuil.md) : strict_word_similarity compare des mots entiers,
 * ce qui évite « telephone » → iPhone ou « pixel » → Pixma que word_similarity laissait passer ;
 * à 0,40 il retrouve « techno » → Tecno et « xiomi » → Xiaomi, que 0,45 manquait.
 */
export const SEUIL_SIMILARITE = 0.4;
/** En dessous, un mot n'est cherché qu'exactement (« hp », « 12 », « m3 » donneraient trop de bruit). */
export const LONGUEUR_MIN_APPROX = 4;
export const MOTS_MAX = 6;

/** Expressions identiques à celles des index : sinon PostgreSQL ne les utilise pas. */
export const TEXTE_ANNONCE = `immutable_unaccent(lower(a.titre || ' ' || a.description))`;
export const TITRE_ANNONCE = `immutable_unaccent(lower(a.titre))`;

/** Mots de la recherche, en minuscules, sans doublons (6 au plus). */
export function motsRecherche(q: string): string[] {
  return [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, MOTS_MAX);
}

/** « % » et « _ » tapés par l'acheteur sont des caractères, pas des jokers. */
export const echapperLike = (mot: string) => mot.replace(/[\\%_]/g, (ch) => `\\${ch}`);

/**
 * Conditions SQL pour les mots, avec leurs paramètres ($n à partir de `premier`).
 * `exact` : expression du nombre de mots trouvés exactement (pour classer les résultats).
 */
export function conditionsRecherche(q: string, premier: number): { where: string[]; exact: string; params: string[] } {
  const where: string[] = [];
  const exacts: string[] = [];
  const params: string[] = [];
  for (const mot of motsRecherche(q)) {
    params.push(echapperLike(mot));
    const like = `${TEXTE_ANNONCE} LIKE '%' || immutable_unaccent($${premier + params.length - 1}) || '%'`;
    exacts.push(`(${like})::int`);
    if (mot.length >= LONGUEUR_MIN_APPROX) {
      params.push(mot);
      where.push(`(${like} OR immutable_unaccent($${premier + params.length - 1}) <<% ${TITRE_ANNONCE})`);
    } else {
      where.push(`(${like})`);
    }
  }
  return { where, exact: exacts.join(' + ') || '0', params };
}

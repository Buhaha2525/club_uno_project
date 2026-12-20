/** Mise en forme commune (prix, dates) — catalogue et fiche produit. */

/** « 185 000 FCFA » */
export const prixFcfa = (prix: number) => `${String(Math.round(prix)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

/** « à l'instant », « il y a 5 min », « il y a 2 h », « hier », « il y a 3 j », puis la date. */
export function ilYa(date: string | Date, now: Date = new Date()): string {
  const d = new Date(date);
  const s = Math.max(0, (now.getTime() - d.getTime()) / 1000);
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 2 * 86_400) return 'hier';
  if (s < 30 * 86_400) return `il y a ${Math.floor(s / 86_400)} j`;
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })}`;
}

/** « 20 décembre 2026 » */
export const dateLongue = (date: string | Date) =>
  new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Ancienneté d'un vendeur : « Membre depuis mars 2025 » */
export const membreDepuis = (date: string | Date) =>
  `Membre depuis ${new Date(date).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`;

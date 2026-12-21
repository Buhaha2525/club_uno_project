import { AnnonceStatut } from '../../common/enums';

/**
 * États d'une annonce (dossier de conception → UML → « États d'une annonce »), côté vendeur (US-18) :
 *
 *   ACTIVE ──vendue──▶ VENDUE
 *   ACTIVE ─┐
 *   VENDUE ─┴archiver─▶ ARCHIVEE ──reactiver──▶ EN_ATTENTE (repasse en modération)
 *
 * La modération (EN_ATTENTE → ACTIVE / REJETEE) est faite par l'admin (US-20) ; la modification d'une
 * annonce la renvoie en EN_ATTENTE (US-09). Toute autre transition demandée ici est refusée (400).
 */
export const ACTIONS_STATUT = ['vendue', 'archiver', 'reactiver'] as const;
export type ActionStatut = (typeof ACTIONS_STATUT)[number];

export const TRANSITIONS: Record<ActionStatut, { depuis: readonly AnnonceStatut[]; vers: AnnonceStatut }> = {
  vendue: { depuis: [AnnonceStatut.ACTIVE], vers: AnnonceStatut.VENDUE },
  archiver: { depuis: [AnnonceStatut.ACTIVE, AnnonceStatut.VENDUE], vers: AnnonceStatut.ARCHIVEE },
  reactiver: { depuis: [AnnonceStatut.ARCHIVEE], vers: AnnonceStatut.EN_ATTENTE },
};

/** Message d'erreur quand l'action n'est pas possible depuis le statut actuel. */
export const TRANSITION_MESSAGES: Record<ActionStatut, string> = {
  vendue: 'Seule une annonce en ligne peut être marquée comme vendue.',
  archiver: 'Seule une annonce en ligne ou vendue peut être archivée.',
  reactiver: 'Seule une annonce archivée peut être réactivée.',
};

/** Message de confirmation affiché au vendeur après l'action. */
export const ACTION_FAITE: Record<ActionStatut, string> = {
  vendue: 'Annonce marquée comme vendue.',
  archiver: 'Annonce archivée : elle n’est plus visible par les acheteurs.',
  reactiver: 'Annonce réactivée : elle repasse en modération avant d’être visible.',
};

export type Transition = { ok: true; vers: AnnonceStatut } | { ok: false; message: string };

export function transition(statut: AnnonceStatut, action: ActionStatut): Transition {
  const t = TRANSITIONS[action];
  return t.depuis.includes(statut) ? { ok: true, vers: t.vers } : { ok: false, message: TRANSITION_MESSAGES[action] };
}

/** Actions possibles depuis un statut (les boutons affichés dans l'espace vendeur). */
export const actionsPossibles = (statut: AnnonceStatut): ActionStatut[] =>
  ACTIONS_STATUT.filter((a) => TRANSITIONS[a].depuis.includes(statut));

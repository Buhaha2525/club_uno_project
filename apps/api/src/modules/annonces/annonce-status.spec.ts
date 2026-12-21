import { AnnonceStatut as S } from '../../common/enums';
import { ACTIONS_STATUT, actionsPossibles, transition, TRANSITION_MESSAGES } from './annonce-status';

describe('États d’une annonce (US-18)', () => {
  // Toutes les combinaisons statut × action : seules celles du diagramme passent.
  const autorisees: Record<string, S> = {
    'ACTIVE vendue': S.VENDUE,
    'ACTIVE archiver': S.ARCHIVEE,
    'VENDUE archiver': S.ARCHIVEE,
    'ARCHIVEE reactiver': S.EN_ATTENTE,
  };
  for (const statut of Object.values(S))
    for (const action of ACTIONS_STATUT) {
      const attendu = autorisees[`${statut} ${action}`];
      it(`${statut} + ${action} → ${attendu ?? 'refusé'}`, () => {
        expect(transition(statut, action)).toEqual(
          attendu ? { ok: true, vers: attendu } : { ok: false, message: TRANSITION_MESSAGES[action] },
        );
      });
    }

  it('boutons possibles par statut', () => {
    expect(actionsPossibles(S.ACTIVE)).toEqual(['vendue', 'archiver']);
    expect(actionsPossibles(S.VENDUE)).toEqual(['archiver']);
    expect(actionsPossibles(S.ARCHIVEE)).toEqual(['reactiver']);
    expect(actionsPossibles(S.EN_ATTENTE)).toEqual([]);
    expect(actionsPossibles(S.REJETEE)).toEqual([]);
  });

  it('vendre une annonce en attente : message clair', () => {
    expect(transition(S.EN_ATTENTE, 'vendue')).toEqual({
      ok: false,
      message: 'Seule une annonce en ligne peut être marquée comme vendue.',
    });
  });
});

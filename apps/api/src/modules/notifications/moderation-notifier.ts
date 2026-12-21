import { Injectable, Logger } from '@nestjs/common';
import { maskPhone } from '../../common/phone.util';

/** Décision de modération à annoncer au vendeur (US-20 → US-21). */
export interface DecisionModeration {
  annonceId: string;
  titre: string;
  decision: 'VALIDEE' | 'REJETEE';
  /** Renseigné pour un rejet */
  motif?: string;
  vendeur: { id: string; prenom: string; telephone: string };
}

/**
 * Point unique où la modération prévient le vendeur. Appelé APRÈS l'enregistrement de la décision ;
 * un échec d'envoi n'annule jamais la décision. Pour l'instant la décision est seulement tracée :
 * l'envoi du SMS (et de l'email si renseigné) est l'objet de la carte US-21.
 */
@Injectable()
export class ModerationNotifier {
  private readonly logger = new Logger(ModerationNotifier.name);

  async notifier(d: DecisionModeration): Promise<void> {
    this.logger.log(
      `Annonce ${d.decision === 'VALIDEE' ? 'validée' : 'rejetée'} « ${d.titre} » (${d.annonceId}) — ` +
        `vendeur ${d.vendeur.prenom} ${maskPhone(d.vendeur.telephone)} à prévenir (US-21)`,
    );
  }
}

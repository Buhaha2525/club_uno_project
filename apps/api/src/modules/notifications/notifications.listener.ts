import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { maskPhone } from '../../common/phone.util';
import { AnnonceModeree, DomainEvents } from '../../common/events/domain-events';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { MailService } from './mail.service';
import { emailModeration, smsModeration } from './messages';
import { SmsService } from './sms.service';

/** Nouvelles tentatives après un échec d'envoi : 30 s, puis 2 min, puis 10 min. */
export const DELAIS_REESSAI_MS = [30_000, 120_000, 600_000];
export const PLANIFICATEUR = Symbol('PLANIFICATEUR');
export type Planificateur = (fn: () => void, ms: number) => void;

/** Minuteur qui ne retient pas l'arrêt de l'API. */
const minuteur: Planificateur = (fn, ms) => setTimeout(fn, ms).unref();

/**
 * Notifie le vendeur après une décision de modération (US-21) : SMS toujours, email s'il en a donné un.
 * Les deux envois sont indépendants ; un échec est journalisé puis réessayé (30 s, 2 min, 10 min),
 * sans jamais toucher à la modération, déjà enregistrée. Les tentatives vivent en mémoire : un
 * redémarrage de l'API pendant ce délai les abandonne (journalisé, à surveiller).
 */
@Injectable()
export class NotificationsListener implements OnModuleInit {
  private readonly logger = new Logger(NotificationsListener.name);
  private readonly planifier: Planificateur;

  constructor(
    private readonly events: DomainEvents,
    private readonly sms: SmsService,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(PLANIFICATEUR) planifier?: Planificateur,
  ) {
    this.planifier = planifier ?? minuteur;
  }

  onModuleInit() {
    this.events.on('annonce.moderee', (e) => this.annonceModeree(e));
  }

  async annonceModeree(e: AnnonceModeree): Promise<void> {
    const qui = `vendeur ${maskPhone(e.vendeur.telephone)}, annonce ${e.annonceId}`;
    const texte = smsModeration(e, this.config.webPublicUrl);
    const email = emailModeration(e, this.config.webPublicUrl);
    await Promise.all([
      this.envoyer(`SMS (${qui})`, () => this.sms.send(e.vendeur.telephone, texte)),
      email && this.envoyer(`email (${qui})`, () => this.mail.send(email)),
    ]);
  }

  /** Envoie ; en cas d'échec, réessaie plus tard selon DELAIS_REESSAI_MS. Ne rejette jamais. */
  private async envoyer(quoi: string, envoi: () => Promise<void>, essai = 0): Promise<void> {
    try {
      await envoi();
      if (essai) this.logger.log(`Notification envoyée au ${essai + 1}e essai : ${quoi}`);
    } catch (err) {
      const delai = DELAIS_REESSAI_MS[essai];
      const detail = (err as Error).message;
      if (delai === undefined) {
        this.logger.error(`Notification abandonnée après ${essai + 1} essais : ${quoi} — ${detail}`);
        return;
      }
      this.logger.warn(
        `Notification non envoyée (essai ${essai + 1}), nouvel essai dans ${delai / 1000} s : ${quoi} — ${detail}`,
      );
      this.planifier(() => void this.envoyer(quoi, envoi, essai + 1), delai);
    }
  }
}

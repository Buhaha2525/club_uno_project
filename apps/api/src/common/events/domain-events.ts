import { EventEmitter } from 'node:events';
import { Global, Injectable, Logger, Module } from '@nestjs/common';

/** Annonce validée ou rejetée par un admin (US-20), émis APRÈS l'enregistrement de la décision. */
export interface AnnonceModeree {
  annonceId: string;
  titre: string;
  decision: 'VALIDEE' | 'REJETEE';
  /** Renseigné pour un rejet */
  motif?: string;
  vendeur: { id: string; prenom: string; telephone: string; email: string | null };
}

export interface Evenements {
  'annonce.moderee': AnnonceModeree;
}

type Ecouteur<K extends keyof Evenements> = (e: Evenements[K]) => Promise<void> | void;

/**
 * Bus d'événements de l'application (même principe que @nestjs/event-emitter, sans dépendance) :
 * l'émetteur ne connaît pas ses écouteurs et n'attend pas leur travail. Une erreur d'écouteur est
 * journalisée et n'atteint jamais l'émetteur (la modération n'est jamais bloquée par un envoi).
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly bus = new EventEmitter();
  /** Travail des écouteurs en cours (les tests peuvent l'attendre) */
  private readonly enCours = new Set<Promise<unknown>>();

  on<K extends keyof Evenements>(nom: K, ecouteur: Ecouteur<K>): void {
    this.bus.on(nom, (e: Evenements[K]) => {
      const travail = Promise.resolve()
        .then(() => ecouteur(e))
        .catch((err: Error) => this.logger.error(`Écouteur de « ${nom} » en échec : ${err.message}`))
        .finally(() => this.enCours.delete(travail));
      this.enCours.add(travail);
    });
  }

  emit<K extends keyof Evenements>(nom: K, e: Evenements[K]): void {
    this.bus.emit(nom, e);
  }

  /** Attend la fin du travail déclenché par les événements déjà émis. */
  async apaiser(): Promise<void> {
    while (this.enCours.size) await Promise.all([...this.enCours]);
  }
}

@Global()
@Module({ providers: [DomainEvents], exports: [DomainEvents] })
export class EventsModule {}

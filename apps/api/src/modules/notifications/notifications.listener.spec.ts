import { Logger } from '@nestjs/common';
import { AnnonceModeree, DomainEvents } from '../../common/events/domain-events';
import { DELAIS_REESSAI_MS, NotificationsListener } from './notifications.listener';

const CONFIG = { webPublicUrl: 'https://secondtech.sn' } as never;
const E: AnnonceModeree = {
  annonceId: 'a1',
  titre: 'HP EliteBook',
  decision: 'REJETEE',
  motif: 'Doublon',
  vendeur: { id: 'v', prenom: 'Moussa', telephone: '771234567', email: 'moussa@exemple.sn' },
};

function setup() {
  const sms = { send: jest.fn(async () => undefined) };
  const mail = { send: jest.fn(async () => undefined) };
  const planifies: Array<{ fn: () => void; ms: number }> = [];
  const events = new DomainEvents();
  const listener = new NotificationsListener(events, sms as never, mail as never, CONFIG, (fn, ms) =>
    planifies.push({ fn, ms }),
  );
  listener.onModuleInit();
  const logs = {
    warn: jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
    error: jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
    log: jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined),
  };
  /** Exécute la prochaine tentative planifiée et attend son résultat. */
  const prochain = async () => {
    planifies.shift()!.fn();
    await new Promise((r) => setImmediate(r));
  };
  return { sms, mail, events, planifies, logs, prochain };
}
afterEach(() => jest.restoreAllMocks());

describe('NotificationsListener (US-21)', () => {
  it('« annonce.moderee » → SMS au numéro du compte + email', async () => {
    const { sms, mail, events } = setup();
    events.emit('annonce.moderee', E);
    await events.apaiser();
    expect(sms.send).toHaveBeenCalledWith('771234567', expect.stringContaining('Motif : Doublon'));
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'moussa@exemple.sn' }));
  });

  it('sans email : SMS seulement', async () => {
    const { sms, mail, events } = setup();
    events.emit('annonce.moderee', { ...E, vendeur: { ...E.vendeur, email: null } });
    await events.apaiser();
    expect(sms.send).toHaveBeenCalledTimes(1);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('SMS en échec : erreur journalisée (numéro masqué), réessai à 30 s puis réussite ; l’email part quand même', async () => {
    const { sms, mail, events, planifies, logs, prochain } = setup();
    sms.send.mockRejectedValueOnce(new Error('HTTP 401 clé invalide'));
    events.emit('annonce.moderee', E);
    await events.apaiser();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(planifies.map((p) => p.ms)).toEqual([30_000]);
    expect(logs.warn.mock.calls[0][0]).toContain('HTTP 401 clé invalide');
    expect(logs.warn.mock.calls[0][0]).toContain('+221 77 ••• •• 67');
    expect(logs.warn.mock.calls[0][0]).not.toContain('771234567');
    await prochain();
    expect(sms.send).toHaveBeenCalledTimes(2);
    expect(logs.log.mock.calls.at(-1)?.[0]).toContain('envoyée au 2e essai');
  });

  it('échecs répétés : 30 s, 2 min, 10 min, puis abandon journalisé', async () => {
    const { sms, events, planifies, logs, prochain } = setup();
    sms.send.mockRejectedValue(new Error('fournisseur coupé'));
    events.emit('annonce.moderee', { ...E, vendeur: { ...E.vendeur, email: null } });
    await events.apaiser();
    const delais: number[] = [];
    while (planifies.length) {
      delais.push(planifies[0].ms);
      await prochain();
    }
    expect(delais).toEqual(DELAIS_REESSAI_MS);
    expect(sms.send).toHaveBeenCalledTimes(4);
    expect(logs.error.mock.calls.at(-1)?.[0]).toContain('abandonnée après 4 essais');
  });
});

describe('DomainEvents', () => {
  it('une erreur d’écouteur est journalisée et ne remonte pas à l’émetteur', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const events = new DomainEvents();
    events.on('annonce.moderee', () => {
      throw new Error('boum');
    });
    expect(() => events.emit('annonce.moderee', E)).not.toThrow();
    await events.apaiser();
    expect(error.mock.calls[0][0]).toContain('boum');
  });
});

import { Logger } from '@nestjs/common';
import { ModerationNotifier } from './moderation-notifier';

describe('ModerationNotifier (US-20 → US-21)', () => {
  it('trace la décision avec le numéro masqué', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await new ModerationNotifier().notifier({
      annonceId: 'a1',
      titre: 'HP',
      decision: 'REJETEE',
      motif: 'Doublon',
      vendeur: { id: 'v', prenom: 'Moussa', telephone: '771234567' },
    });
    expect(log.mock.calls[0][0]).toContain('rejetée « HP »');
    expect(log.mock.calls[0][0]).toContain('+221 77 ••• •• 67');
    expect(log.mock.calls[0][0]).not.toContain('771234567');
    log.mockRestore();
  });
});

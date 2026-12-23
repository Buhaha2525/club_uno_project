import { operateur, smsExemples } from './sms-test';

describe('sms-test : opérateur du numéro', () => {
  it.each([
    ['771234567', 'Orange'],
    ['781234567', 'Orange'],
    ['761234567', 'Yas (ex-Free)'],
    ['701234567', 'Expresso'],
    ['331234567', 'fixe'],
    ['991234567', 'inconnu'],
  ])('%s → %s', (n, op) => expect(operateur(n)).toBe(op));
});

describe('sms-test --moderation (US-21)', () => {
  it('les 2 SMS de modération, chacun en 1 SMS', () => {
    const [valide, rejete] = smsExemples('https://secondtech.sn', '771234567');
    expect(valide).toContain('est en ligne. https://secondtech.sn/annonce/');
    expect(rejete).toContain('Motif : Photos floues ou absentes.');
    for (const t of [valide, rejete]) expect(t.length).toBeLessThanOrEqual(160);
  });
});

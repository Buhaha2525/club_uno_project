import { operateur } from './sms-test';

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

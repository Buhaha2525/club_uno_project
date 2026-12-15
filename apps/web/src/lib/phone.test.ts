import { formatPhone, normalizePhone } from './phone';

describe('normalizePhone (web)', () => {
  it.each([
    ['77 123 45 67', '771234567'],
    ['+221 78 123 45 67', '781234567'],
    ['00221701234567', '701234567'],
    ['33 820 00 00', '338200000'],
  ])('accepte %s', (input, out) => expect(normalizePhone(input)).toBe(out));

  it.each(['79 123 45 67', '+33 6 12 34 56 78', '12345', '', '77 123 45 6a'])('refuse %s', (input) =>
    expect(normalizePhone(input)).toBeNull(),
  );
});

describe('formatPhone', () => {
  it('groupe les chiffres', () => expect(formatPhone('771234567')).toBe('77 123 45 67'));
  it('limite à 9 chiffres', () => expect(formatPhone('7712345678999')).toBe('77 123 45 67'));
});

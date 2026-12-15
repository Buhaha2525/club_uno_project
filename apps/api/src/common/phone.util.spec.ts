import { maskPhone, normalizePhone, toE164 } from './phone.util';

describe('normalizePhone', () => {
  it.each([
    ['77 123 45 67', '771234567'],
    ['771234567', '771234567'],
    ['+221 78 123 45 67', '781234567'],
    ['+221781234567', '781234567'],
    ['00221701234567', '701234567'],
    ['00 221 70 123 45 67', '701234567'],
    ['221 76 123 45 67', '761234567'],
    ['75.123.45.67', '751234567'],
    ['77-123-45-67', '771234567'],
    ['33 820 00 00', '338200000'],
  ])('accepte « %s » → %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    ['79 123 45 67', 'préfixe 79 inexistant'],
    ['72 123 45 67', 'préfixe 72 inexistant'],
    ['+33 6 12 34 56 78', 'numéro français'],
    ['+1 771234567', 'mauvais indicatif'],
    ['12345', 'trop court'],
    ['77 123 45 678', 'trop long'],
    ['77 123 45 6a', 'contient une lettre'],
    ['', 'vide'],
    ['   ', 'espaces seulement'],
  ])('refuse « %s » (%s)', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('refuse une valeur qui n’est pas une chaîne', () => {
    expect(normalizePhone(771234567)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe('formatage', () => {
  it('masque le numéro', () => expect(maskPhone('771234567')).toBe('+221 77 ••• •• 67'));
  it('produit le format international', () => expect(toE164('771234567')).toBe('+221771234567'));
});

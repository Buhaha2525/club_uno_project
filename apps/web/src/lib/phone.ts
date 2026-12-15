/**
 * Même règle que l'API (apps/api/src/common/phone.util.ts) :
 * mobiles 70, 75, 76, 77, 78 et fixes 33, 9 chiffres, avec ou sans +221 / 00221.
 */
const SN_PHONE = /^(7[05678]|33)\d{7}$/;

export function normalizePhone(input: string): string | null {
  if (!input.trim() || /[^\d\s.+()-]/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if (input.trim().startsWith('+') && !digits.startsWith('221')) return null;
  if (digits.startsWith('00221')) digits = digits.slice(5);
  else if (digits.startsWith('221') && digits.length === 12) digits = digits.slice(3);
  return SN_PHONE.test(digits) ? digits : null;
}

/** « 771234567 » → « 77 123 45 67 » pendant la saisie */
export function formatPhone(input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
}

export const PHONE_ERROR = 'Numéro sénégalais invalide (ex. 77 123 45 67)';

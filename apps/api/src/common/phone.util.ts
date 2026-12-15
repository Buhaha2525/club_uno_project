/**
 * Numéros sénégalais acceptés (CDC Épic 3) :
 *  - mobiles : 70, 75, 76, 77, 78
 *  - fixes   : 33
 * 9 chiffres, avec ou sans indicatif +221 / 00221 / 221, espaces, points ou tirets tolérés.
 * Stockage normalisé : 9 chiffres (ex. « +221 77 123 45 67 » → « 771234567 »).
 */
const SN_PHONE = /^(7[05678]|33)\d{7}$/;

export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string' || !input.trim()) return null;
  if (/[^\d\s.+()-]/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if (input.trim().startsWith('+') && !digits.startsWith('221')) return null;
  if (digits.startsWith('00221')) digits = digits.slice(5);
  else if (digits.startsWith('221') && digits.length === 12) digits = digits.slice(3);
  return SN_PHONE.test(digits) ? digits : null;
}

export const isSenegalPhone = (input: unknown): boolean => normalizePhone(input) !== null;

export const toE164 = (phone9: string): string => `+221${phone9}`;

/** « 771234567 » → « +221 77 ••• •• 67 » (affichage sans révéler le numéro) */
export const maskPhone = (phone9: string): string => `+221 ${phone9.slice(0, 2)} ••• •• ${phone9.slice(7)}`;

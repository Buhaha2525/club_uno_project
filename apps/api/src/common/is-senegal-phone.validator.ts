import { registerDecorator, ValidationOptions } from 'class-validator';
import { isSenegalPhone } from './phone.util';

export const SENEGAL_PHONE_MESSAGE = 'Numéro sénégalais invalide (ex. 77 123 45 67 ou +221 77 123 45 67)';

/** Décorateur class-validator : n'accepte que les numéros sénégalais (cf. phone.util.ts). */
export function IsSenegalPhone(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isSenegalPhone',
      target: object.constructor,
      propertyName,
      options: { message: SENEGAL_PHONE_MESSAGE, ...options },
      validator: { validate: (value: unknown) => isSenegalPhone(value) },
    });
}

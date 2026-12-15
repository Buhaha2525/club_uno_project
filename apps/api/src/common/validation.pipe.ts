import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';

const PRIORITY = ['whitelistValidation', 'isDefined', 'isNotEmpty', 'isString'];

/**
 * Renvoie les erreurs de validation champ par champ, pour que le front
 * puisse afficher chaque message sous le bon champ :
 * { statusCode: 400, message: "…", errors: { telephone: "Numéro sénégalais invalide…" } }
 */
export function buildValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (validationErrors: ValidationError[]) => {
      const errors: Record<string, string> = {};
      for (const e of validationErrors) {
        const c = e.constraints ?? {};
        // Un champ absent doit afficher « … est obligatoire », pas une règle de longueur ou de format.
        const key = PRIORITY.find((k) => k in c) ?? Object.keys(c)[0];
        errors[e.property] = key === 'whitelistValidation' ? 'Champ non autorisé' : key ? c[key] : 'Valeur invalide';
      }
      return new BadRequestException({
        statusCode: 400,
        message: 'Certains champs sont invalides',
        errors,
      });
    },
  });
}

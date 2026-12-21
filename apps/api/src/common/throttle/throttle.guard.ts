import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

export const THROTTLE_MESSAGE = 'Trop de demandes. Réessayez dans une minute.';

/** Limite de requêtes par adresse IP (@Throttle), avec une erreur 429 en français. */
@Injectable()
export class LimiteGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(): Promise<void> {
    throw new HttpException(
      { statusCode: 429, code: 'TOO_MANY_REQUESTS', message: THROTTLE_MESSAGE },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

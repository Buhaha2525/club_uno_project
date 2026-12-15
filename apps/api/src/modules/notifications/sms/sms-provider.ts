/** Un fournisseur d'envoi de SMS. `to` est au format international (+221771234567). */
export interface SmsProvider {
  readonly name: string;
  send(to: string, text: string): Promise<void>;
}

export class SmsDeliveryError extends Error {
  constructor(provider: string, detail: string) {
    super(`Échec d'envoi SMS via ${provider} : ${detail}`);
  }
}

/** Lit la réponse d'erreur sans jamais faire échouer la lecture elle-même. */
export async function failure(provider: string, res: Response): Promise<SmsDeliveryError> {
  const body = await res.text().catch(() => '');
  return new SmsDeliveryError(provider, `HTTP ${res.status} ${body.slice(0, 200)}`);
}

import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { SmsService } from '../notifications/sms.service';
import { OtpCode } from './otp-code.entity';
import { OTP, OTP_MESSAGES, OtpService } from './otp.service';

/** Dépôt en mémoire, suffisant pour tester la logique du service sans base de données. */
class MemoryRepo {
  rows: OtpCode[] = [];
  create = (o: Partial<OtpCode>) => ({ id: `otp${this.rows.length + 1}`, essais: 0, utilise: false, ...o }) as OtpCode;
  save = async (o: OtpCode) => (this.rows.push(o), o);
  find = async ({ where }: { where: { telephone: string; createdAt: { value: Date } } }) =>
    this.rows
      .filter((r) => r.telephone === where.telephone && r.createdAt > where.createdAt.value)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  findOne = async ({ where }: { where: { telephone: string; utilise: boolean } }) =>
    this.rows.filter((r) => r.telephone === where.telephone && r.utilise === where.utilise).at(-1) ?? null;
  update = async (where: Partial<OtpCode>, patch: Partial<OtpCode>) => {
    const hit = this.rows.filter((r) => Object.entries(where).every(([k, v]) => r[k as keyof OtpCode] === v));
    hit.forEach((r) => Object.assign(r, patch));
    return { affected: hit.length };
  };
  query = async (_sql: string, [id, max]: [string, number]) => {
    const r = this.rows.find((x) => x.id === id && x.essais < max);
    if (!r) return [];
    r.essais += 1;
    return [{ essais: r.essais }];
  };
}

describe('OtpService', () => {
  let repo: MemoryRepo;
  let sms: { send: jest.Mock };
  let now: Date;
  let service: OtpService;
  const tel = '771234567';
  const lastCode = () => sms.send.mock.calls.at(-1)[1].match(/(\d{6})/)[1] as string;
  const advance = (ms: number) => (now = new Date(now.getTime() + ms));

  beforeEach(() => {
    repo = new MemoryRepo();
    sms = { send: jest.fn().mockResolvedValue(undefined) };
    now = new Date('2026-12-15T10:00:00Z');
    service = new OtpService(repo as unknown as Repository<OtpCode>, sms as unknown as SmsService, () => now);
  });

  it('envoie un code à 6 chiffres, haché, valable 5 minutes', async () => {
    await service.send(tel);
    expect(sms.send).toHaveBeenCalledWith(tel, expect.stringMatching(/est \d{6}\. Il expire dans 5 minutes\.$/));
    expect(repo.rows[0].codeHash).not.toContain(lastCode());
    expect(repo.rows[0].expireLe.getTime() - now.getTime()).toBe(OTP.TTL_MS);
  });

  it('accepte le bon code une seule fois', async () => {
    await service.send(tel);
    const code = lastCode();
    await service.verify(tel, code);
    await expect(service.verify(tel, code)).rejects.toThrow(OTP_MESSAGES.expire);
  });

  it('décompte les essais puis bloque', async () => {
    await service.send(tel);
    const bad = lastCode() === '000000' ? '111111' : '000000';
    const msgs: string[] = [];
    for (let i = 0; i < 6; i++)
      msgs.push(
        await service.verify(tel, bad).then(
          () => 'accepté',
          (e: BadRequestException) => e.message,
        ),
      );
    expect(msgs).toEqual([
      OTP_MESSAGES.incorrect(4),
      OTP_MESSAGES.incorrect(3),
      OTP_MESSAGES.incorrect(2),
      OTP_MESSAGES.incorrect(1),
      OTP_MESSAGES.incorrect(0),
      OTP_MESSAGES.tropEssais,
    ]);
  });

  it('bloque si un essai concurrent a atteint la limite entre-temps', async () => {
    await service.send(tel);
    repo.query = async () => [];
    await expect(service.verify(tel, '999999')).rejects.toThrow(OTP_MESSAGES.tropEssais);
  });

  it('accepte le résultat d’UPDATE … RETURNING sous forme [lignes, nombre]', async () => {
    await service.send(tel);
    const original = repo.query.bind(repo);
    repo.query = async (sql: string, params: [string, number]) => [await original(sql, params), 1];
    await expect(service.verify(tel, lastCode() === '000000' ? '111111' : '000000')).rejects.toThrow(
      OTP_MESSAGES.incorrect(4),
    );
  });

  it('refuse un code expiré', async () => {
    await service.send(tel);
    advance(OTP.TTL_MS);
    await expect(service.verify(tel, lastCode())).rejects.toThrow(OTP_MESSAGES.expire);
  });

  it('refuse quand aucun code n’a été envoyé', async () => {
    await expect(service.verify(tel, '123456')).rejects.toThrow(OTP_MESSAGES.expire);
  });

  it('refuse si le code a été consommé entre la lecture et la validation', async () => {
    await service.send(tel);
    const code = lastCode();
    const original = repo.update.bind(repo);
    repo.update = async (where, patch) => ('id' in where ? { affected: 0 } : original(where, patch));
    await expect(service.verify(tel, code)).rejects.toThrow(OTP_MESSAGES.expire);
  });

  it('invalide l’ancien code à chaque nouvel envoi', async () => {
    await service.send(tel);
    advance(1000);
    await service.send(tel);
    expect(repo.rows.map((r) => r.utilise)).toEqual([true, false]);
  });

  it('impose le délai de 45 s seulement pour le bouton « Renvoyer »', async () => {
    await service.send(tel);
    advance(10_000);
    await expect(service.send(tel, true)).rejects.toMatchObject({ response: { retryAfterSeconds: 35 } });
    await expect(service.send(tel)).resolves.toBeUndefined();
  });

  it('refuse le 6e code de l’heure avec le temps d’attente restant', async () => {
    for (let i = 0; i < OTP.MAX_ENVOIS_PAR_HEURE; i++) {
      await service.send(tel);
      advance(60_000);
    }
    const err = (await service.send(tel).catch((e) => e)) as HttpException;
    expect(err.getStatus()).toBe(429);
    expect(err.getResponse()).toMatchObject({ message: OTP_MESSAGES.tropEnvois, retryAfterSeconds: 55 * 60 });
  });

  it('renvoie 503 et invalide le code si le SMS ne part pas', async () => {
    sms.send.mockRejectedValue(new Error('panne'));
    await expect(service.send(tel)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.rows[0].utilise).toBe(true);
  });

  it('accorde le pluriel du nombre d’essais', () => {
    expect(OTP_MESSAGES.incorrect(1)).toBe('Code incorrect — 1 essai restant');
    expect(OTP_MESSAGES.incorrect(2)).toBe('Code incorrect — 2 essais restants');
  });
});

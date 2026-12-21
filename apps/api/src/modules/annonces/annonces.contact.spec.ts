import { ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { LimiteGuard, THROTTLE_MESSAGE } from '../../common/throttle/throttle.guard';
import { AnnonceStatut, UserStatut } from '../../common/enums';
import { AnnoncesController } from './annonces.controller';
import { AnnoncesService, messageWhatsapp } from './annonces.service';

const row = (o: object = {}) => ({
  titre: 'HP EliteBook 840 G6',
  slug: 'hp-1',
  statut: AnnonceStatut.ACTIVE,
  telephone: '771112233',
  whatsapp: null,
  vendeur_statut: UserStatut.ACTIF,
  ...o,
});
const service = (r: object | null) =>
  new AnnoncesService({ query: jest.fn(async () => (r ? [r] : [])) } as never, {} as never, {} as never);

describe('contactLink (US-15)', () => {
  it('message WhatsApp pré-rempli', () => {
    expect(messageWhatsapp('HP', 'https://s.sn/a')).toBe(
      'Bonjour, je suis intéressé(e) par votre annonce « HP » vue sur SecondTech Sn : https://s.sn/a',
    );
  });

  it('WhatsApp (numéro WhatsApp prioritaire) et appel', async () => {
    const wa = await service(row()).contactLink('a1', 'whatsapp', 'https://s.sn');
    expect(wa.url).toBe(
      `https://wa.me/221771112233?text=${encodeURIComponent(messageWhatsapp('HP EliteBook 840 G6', 'https://s.sn/annonce/hp-1-a1'))}`,
    );
    expect((await service(row({ whatsapp: '781112233' })).contactLink('a1', 'whatsapp', 'https://s.sn')).url).toMatch(
      /^https:\/\/wa\.me\/221781112233\?/,
    );
    expect(await service(row({ whatsapp: '781112233' })).contactLink('a1', 'appel', 'x')).toEqual({
      url: 'tel:+221771112233',
    });
  });

  it('vendue → 409 ; non publiée, vendeur suspendu ou inconnue → 404', async () => {
    await expect(service(row({ statut: AnnonceStatut.VENDUE })).contactLink('a1', 'appel', 'x')).rejects.toBeInstanceOf(
      ConflictException,
    );
    for (const o of [
      { statut: AnnonceStatut.EN_ATTENTE },
      { statut: AnnonceStatut.ARCHIVEE },
      { vendeur_statut: UserStatut.SUSPENDU },
    ])
      await expect(service(row(o)).contactLink('a1', 'appel', 'x')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service(null).contactLink('a1', 'appel', 'x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('contrôleur : pas de cache, adresse du site depuis la configuration', async () => {
    const headers: Record<string, string> = {};
    const c = new AnnoncesController(service(row()), { webPublicUrl: 'https://secondtech.sn' } as never, {} as never);
    const res = await c.contact('a1', { canal: 'whatsapp' }, {
      setHeader: (k: string, v: string) => (headers[k] = v),
    } as never);
    expect(headers['Cache-Control']).toBe('no-store');
    expect(decodeURIComponent(res.url)).toContain('https://secondtech.sn/annonce/hp-1-a1');
  });
});

describe('LimiteGuard', () => {
  it('429 en français', async () => {
    const guard = Object.create(LimiteGuard.prototype) as { throwThrottlingException: () => Promise<void> };
    const err = await guard.throwThrottlingException().catch((e: HttpException) => e);
    expect((err as HttpException).getStatus()).toBe(429);
    expect((err as HttpException).getResponse()).toEqual({
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
      message: THROTTLE_MESSAGE,
    });
  });
});

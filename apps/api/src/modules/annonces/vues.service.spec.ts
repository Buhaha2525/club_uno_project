import { Role } from '../../common/enums';
import { PURGE_MS, VuesService } from './vues.service';

const CONFIG = { jwt: { secret: 'secret-de-test' } } as never;
const ID = '3f9a2c10-0000-4000-8000-000000000001';

function setup(compte = true) {
  let t = 1_000_000;
  const db = {
    query: jest.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.startsWith('DELETE')) return [];
      if (sql.includes('sum(vues)')) return [{ total: '1250' }];
      return compte ? [{ vues: 4 }] : [];
    }),
  };
  const service = new VuesService(db as never, CONFIG, () => t);
  return { service, db, avancer: (ms: number) => (t += ms) };
}

describe('VuesService (US-19)', () => {
  it('empreinte : stable, différente par visiteur, jamais l’identifiant ou l’IP en clair', () => {
    const { service } = setup();
    const a = service.empreinte({ id: 'AAAAAAAA-0000-4000-8000-000000000000' });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(service.empreinte({ id: 'aaaaaaaa-0000-4000-8000-000000000000' })).toBe(a); // casse ignorée
    expect(service.empreinte({ id: 'bbbbbbbb-0000-4000-8000-000000000000' })).not.toBe(a);
    const ip = service.empreinte({ ip: '41.82.10.5', userAgent: 'Android' });
    expect(ip).not.toContain('41.82');
    expect(service.empreinte({ ip: '41.82.10.5', userAgent: 'iPhone' })).not.toBe(ip); // 2 téléphones, même Wi-Fi
    expect(new VuesService({} as never, { jwt: { secret: 'autre' } } as never).empreinte({ id: 'x' })).not.toBe(
      service.empreinte({ id: 'x' }),
    );
  });

  it('compte en une requête : annonce en ligne, vendeur actif, hors propriétaire, 24 h', async () => {
    const { service, db } = setup();
    await expect(service.compter(ID, { id: 'v1' }, { id: 'u2', role: Role.VENDEUR })).resolves.toBe(true);
    const [sql, params] = db.query.mock.calls.find(([q]) => q.startsWith('WITH'))!;
    expect(sql).toContain(`a.statut = 'ACTIVE'`);
    expect(sql).toContain(`u.statut = 'ACTIF'`);
    expect(sql).toContain('a.vendeur_id IS DISTINCT FROM $3::uuid');
    expect(sql).toContain('ON CONFLICT (annonce_id, visiteur) DO UPDATE');
    expect(params).toEqual([ID, service.empreinte({ id: 'v1' }), 'u2', 24]);
  });

  it('déjà vue (ou non comptable) → faux ; un admin ne compte jamais, sans requête', async () => {
    const { service, db } = setup(false);
    await expect(service.compter(ID, { id: 'v1' })).resolves.toBe(false);
    db.query.mockClear();
    await expect(service.compter(ID, { id: 'v1' }, { id: 'adm', role: Role.ADMIN })).resolves.toBe(false);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('purge les traces de plus de 24 h au plus une fois par heure ; un échec de purge est sans effet', async () => {
    const { service, db, avancer } = setup();
    const purges = () => db.query.mock.calls.filter(([q]) => q.startsWith('DELETE')).length;
    await service.compter(ID, { id: 'v1' });
    await service.compter(ID, { id: 'v2' });
    expect(purges()).toBe(1);
    avancer(PURGE_MS);
    db.query.mockImplementationOnce(async () => {
      throw new Error('base indisponible');
    });
    await service.compter(ID, { id: 'v3' });
    expect(purges()).toBe(2);
  });

  it('total des vues pour l’admin', async () => {
    await expect(setup().service.total()).resolves.toBe(1250);
  });
});

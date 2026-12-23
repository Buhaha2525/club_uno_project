import { ConflictException, NotFoundException } from '@nestjs/common';
import { AdminAction, Role } from '../../common/enums';
import { AdminCategoriesService, slugCategorie } from './admin-categories.service';

const ADMIN = { id: 'adm', role: Role.ADMIN };
const existantes = [
  { id: 'c1', nom: 'Accessoires', slug: 'accessoires', ordre: 6, actif: true },
  { id: 'c2', nom: 'Autre', slug: 'autre', ordre: 9, actif: true },
];

function setup() {
  const saved: object[] = [];
  const catRepo = {
    create: (x: object) => x,
    save: jest.fn(async (x: object) => {
      saved.push(x);
      return { id: 'new', ...x };
    }),
    findOne: jest.fn(async ({ where }: { where: { id: string } }) => existantes.find((c) => c.id === where.id) ?? null),
    update: jest.fn(async () => undefined),
  };
  const logRepo = { insert: jest.fn(async () => undefined) };
  const userRepo = { findOne: jest.fn(async () => ({ prenom: 'Awa', nom: 'Fall' })) };
  const repos: Record<string, unknown> = { Category: catRepo, AdminLog: logRepo, User: userRepo };
  const m = {
    getRepository: (e: { name: string }) => repos[e.name],
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('LOCK')) return [];
      if (sql.includes('max(ordre)')) return [{ max: 9 }];
      if (sql.includes('slug LIKE'))
        return existantes.filter((c) => c.slug.startsWith(String(params![0]).slice(0, -1)));
      return existantes;
    }),
  };
  const db = {
    transaction: jest.fn(async (fn: (x: unknown) => unknown) => fn(m)),
    query: jest.fn(async () => [{ id: 'new' }, { id: 'c1' }]),
  };
  return { service: new AdminCategoriesService(db as never), catRepo, logRepo, saved, db };
}

describe('AdminCategoriesService (US-22)', () => {
  it('slug : accents, espaces, ponctuation', () => {
    expect(slugCategorie('Consoles de jeux')).toBe('consoles-de-jeux');
    expect(slugCategorie('  Écrans & moniteurs ')).toBe('ecrans-moniteurs');
    expect(slugCategorie('!!!')).toBe('categorie');
  });

  it('création : slug, placée en dernier, icône par défaut, journalisée', async () => {
    const { service, saved, logRepo } = setup();
    await service.create(ADMIN, 'Consoles de jeux');
    expect(saved[0]).toEqual({
      nom: 'Consoles de jeux',
      slug: 'consoles-de-jeux',
      icone: 'tag',
      ordre: 10,
      actif: true,
    });
    expect(logRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: AdminAction.CATEGORIE_CREEE, entite: 'CATEGORIE', adminNom: 'Awa Fall' }),
    );
  });

  it('doublon à la casse et aux accents près → 409 ; slug déjà pris par une autre → suffixe', async () => {
    const { service, saved } = setup();
    await expect(service.create(ADMIN, 'ACCÉSSOIRES')).rejects.toBeInstanceOf(ConflictException);
    existantes.push({ id: 'c3', nom: 'Ancien nom', slug: 'consoles', ordre: 7, actif: false });
    await service.create(ADMIN, 'Consoles');
    expect(saved[0]).toMatchObject({ slug: 'consoles-2' });
    existantes.pop();
  });

  it('modification : seuls les champs changés sont journalisés (avant / après) ; rien à changer → rien', async () => {
    const { service, catRepo, logRepo } = setup();
    await service.update(ADMIN, 'c1', { nom: 'Accessoires', ordre: 2, actif: false });
    expect(catRepo.update).toHaveBeenCalledWith({ id: 'c1' }, { ordre: 2, actif: false });
    expect(logRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AdminAction.CATEGORIE_MODIFIEE,
        details: { slug: 'accessoires', avant: { ordre: 6, actif: true }, apres: { ordre: 2, actif: false } },
      }),
    );
    catRepo.update.mockClear();
    await service.update(ADMIN, 'c1', { ordre: 6 });
    expect(catRepo.update).not.toHaveBeenCalled();
  });

  it('renommer comme une autre catégorie → 409 ; inconnue → 404', async () => {
    const { service } = setup();
    await expect(service.update(ADMIN, 'c1', { nom: 'autre' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.update(ADMIN, 'zz', { actif: false })).rejects.toBeInstanceOf(NotFoundException);
  });
});

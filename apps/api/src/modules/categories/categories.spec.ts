import { CATEGORIES_V1 } from './categories.data';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

describe('Catégories V1', () => {
  it('reprend les 9 catégories du cahier des charges, dans l’ordre', () => {
    expect(CATEGORIES_V1.map((c) => c.nom)).toEqual([
      'Ordinateurs portables',
      'Ordinateurs de bureau',
      'Imprimantes et périphériques',
      'Téléphones et tablettes',
      'Composants et pièces détachées',
      'Accessoires (souris, clavier, câbles, sacs…)',
      'Réseaux et serveurs',
      'Logiciels et licences',
      'Autre',
    ]);
  });

  it('a des slugs uniques, en minuscules sans accent, utilisables dans une URL', () => {
    const slugs = CATEGORIES_V1.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(9);
    slugs.forEach((s) => expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
    expect(slugs[0]).toBe('ordinateurs-portables');
  });

  it('a une icône Lucide (kebab-case) pour chaque catégorie', () => {
    CATEGORIES_V1.forEach((c) => expect(c.icone).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
  });
});

describe('CategoriesService / Controller', () => {
  it('ne demande que les catégories actives, triées par ordre', async () => {
    const repo = { find: jest.fn().mockResolvedValue(['c']), findOne: jest.fn().mockResolvedValue(null) };
    const service = new CategoriesService(repo as never);
    await expect(new CategoriesController(service).list()).resolves.toEqual(['c']);
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { actif: true }, order: { ordre: 'ASC', nom: 'ASC' } }),
    );
    await service.findActiveById('x');
    expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 'x', actif: true } });
  });
});

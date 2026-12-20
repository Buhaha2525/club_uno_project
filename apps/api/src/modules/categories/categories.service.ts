import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './category.entity';

export type CategoryView = Pick<Category, 'id' | 'nom' | 'slug' | 'icone' | 'ordre'>;

@Injectable()
export class CategoriesService {
  constructor(@InjectRepository(Category) private readonly repo: Repository<Category>) {}

  /** Catégories visibles (catalogue, formulaire de dépôt), triées par ordre. */
  findActive(): Promise<CategoryView[]> {
    return this.repo.find({
      select: { id: true, nom: true, slug: true, icone: true, ordre: true },
      where: { actif: true },
      order: { ordre: 'ASC', nom: 'ASC' },
    });
  }

  /** Pour US-06 (dépôt d'annonce) : la catégorie choisie existe-t-elle et est-elle active ? */
  findActiveById(id: string): Promise<Category | null> {
    return this.repo.findOne({ where: { id, actif: true } });
  }
}

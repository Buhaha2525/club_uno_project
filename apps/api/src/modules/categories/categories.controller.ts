import { Controller, Get, Header } from '@nestjs/common';
import { CategoriesService, CategoryView } from './categories.service';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Catégories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** Public (pas de jeton) : utilisé par le catalogue et le formulaire de dépôt. */
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  list(): Promise<CategoryView[]> {
    return this.categories.findActive();
  }
}

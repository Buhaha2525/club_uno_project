import { Controller, Get, Header } from '@nestjs/common';
import { CategoriesService, CategoryView } from './categories.service';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Catégories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /**
   * Public (pas de jeton) : utilisé par le catalogue et le formulaire de dépôt. Cache court (1 min) :
   * une catégorie ajoutée ou masquée par l'admin (US-22) apparaît vite partout.
   */
  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  list(): Promise<CategoryView[]> {
    return this.categories.findActive();
  }
}

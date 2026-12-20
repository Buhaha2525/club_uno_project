import { Controller, Get, Header, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { AnnoncesService } from '../annonces/annonces.service';
import { pageIntrouvable, pagePartage } from './partage.html';

@ApiTags('Partage')
@Controller('partage')
export class PartageController {
  constructor(
    private readonly annonces: AnnoncesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Lien de partage d'une annonce (US-16) : page HTML avec les balises Open Graph (photo 1200×630, titre,
   * prix) lues par WhatsApp et Facebook, qui renvoie aussitôt les personnes vers la fiche du site.
   */
  @Get('annonce/:id')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiProduces('text/html')
  @ApiOkResponse({ description: 'Page HTML avec balises Open Graph, redirige vers la fiche' })
  @ApiNotFoundResponse({ description: 'Annonce introuvable ou non publiée' })
  async annonce(@Param('id') id: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    const site = this.config.webPublicUrl;
    try {
      // Adresse invalide : même page « introuvable » (en HTML, pas en JSON) qu'une annonce inexistante.
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new NotFoundException();
      const a = await this.annonces.findPublic(id); // visiteur anonyme : seulement les annonces publiques
      res.setHeader('Cache-Control', 'public, max-age=300');
      return pagePartage(
        a,
        `${site}/annonce/${a.slug}-${a.id}`,
        `${this.config.photos.publicUrl}/partage/annonce/${a.id}`,
      );
    } catch (e) {
      if (!(e instanceof NotFoundException)) throw e;
      res.status(404);
      res.setHeader('Cache-Control', 'public, max-age=60');
      return pageIntrouvable(site);
    }
  }
}

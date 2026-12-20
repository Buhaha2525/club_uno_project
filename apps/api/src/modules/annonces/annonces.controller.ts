import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser } from '../../common/auth/decorators';
import { AnnonceCreee, AnnoncesService, MonAnnonce } from './annonces.service';
import { CreateAnnonceDto } from './dto/create-annonce.dto';

@ApiTags('Annonces')
@Controller()
export class AnnoncesController {
  constructor(private readonly annonces: AnnoncesService) {}

  /** Crée une annonce (statut « En attente » de modération). Les photos sont envoyées avant via POST /uploads/photos. */
  @Post('annonces')
  @Auth()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnnonceDto): Promise<AnnonceCreee> {
    return this.annonces.create(user.id, dto);
  }

  /** Annonces du vendeur connecté. */
  @Get('vendeur/annonces')
  @Auth()
  mine(@CurrentUser() user: AuthUser): Promise<MonAnnonce[]> {
    return this.annonces.listMine(user.id);
  }
}

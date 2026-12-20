import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { LimiteGuard } from '../../common/throttle/throttle.guard';
import { ContactDto, ContactLinkDto } from './dto/contact.dto';
import { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser, OptionalAuth } from '../../common/auth/decorators';
import { ANNONCE_MESSAGES, AnnonceCreee, AnnoncesService, MonAnnonce } from './annonces.service';
import {
  AnnonceCreeeDto,
  AnnonceDetailDto,
  AnnoncePubliqueDto,
  MonAnnonceDto,
  PageAnnoncesDto,
} from './dto/annonce-response.dto';
import { QueryAnnoncesDto } from './dto/query-annonces.dto';
import { CreateAnnonceDto } from './dto/create-annonce.dto';
import { UpdateAnnonceDto } from './dto/update-annonce.dto';

/** Identifiant mal formé : même réponse qu'une annonce inexistante. */
const annonceId = new ParseUUIDPipe({
  exceptionFactory: () => new NotFoundException({ code: 'ANNONCE_NOT_FOUND', message: ANNONCE_MESSAGES.notFound }),
});

@ApiTags('Annonces')
@ApiUnauthorizedResponse({ description: 'Session absente ou expirée' })
@Controller()
export class AnnoncesController {
  constructor(
    private readonly annonces: AnnoncesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Catalogue public, sans compte (US-10) : annonces en ligne, plus récentes d'abord, 20 par page (48 max).
   * Réponse légère pour la grille, sans numéro de téléphone.
   */
  @Get('annonces')
  // Mis en cache une minute par le navigateur et les proxys : accueil rapide en 3G.
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  @ApiOkResponse({ type: PageAnnoncesDto })
  @ApiBadRequestResponse({ description: 'Paramètre invalide (page, limit > 48…)' })
  search(@Query() query: QueryAnnoncesDto): Promise<PageAnnoncesDto> {
    return this.annonces.search(query);
  }

  /**
   * Fiche produit publique (US-14), sans compte : annonce en ligne ou vendue. Une annonce en attente,
   * rejetée ou archivée renvoie 404, sauf pour son vendeur ou un admin connectés (aperçu).
   * Jamais de numéro de téléphone (le contact passe par US-15).
   */
  @Get('annonces/:id')
  @OptionalAuth()
  @ApiOkResponse({ type: AnnoncePubliqueDto })
  @ApiNotFoundResponse({ description: 'Annonce introuvable ou non publiée' })
  async findPublic(
    @Param('id', annonceId) id: string,
    @CurrentUser() viewer: AuthUser | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AnnoncePubliqueDto> {
    const annonce = await this.annonces.findPublic(id, viewer);
    // Un aperçu (annonce non publique) ne doit jamais rester dans un cache partagé.
    res.setHeader('Cache-Control', annonce.apercu ? 'private, no-store' : 'public, max-age=60');
    res.setHeader('Vary', 'Authorization');
    return annonce;
  }

  /**
   * Contact du vendeur (US-15), sans compte : renvoie seulement le lien à ouvrir (WhatsApp avec message
   * pré-rempli, ou appel). Le numéro n'apparaît jamais dans la fiche. 20 demandes par minute et par IP.
   */
  @Post('annonces/:id/contact')
  @HttpCode(200)
  @UseGuards(LimiteGuard)
  @Throttle({ default: { limit: () => Number(process.env.CONTACT_RATE_LIMIT_PER_MINUTE ?? 20), ttl: 60_000 } })
  @ApiOkResponse({ type: ContactLinkDto })
  @ApiNotFoundResponse({ description: 'Annonce introuvable ou non publiée' })
  @ApiConflictResponse({ description: 'Annonce vendue : contact impossible' })
  @ApiTooManyRequestsResponse({ description: 'Plus de 20 demandes en une minute depuis la même adresse IP' })
  contact(
    @Param('id', annonceId) id: string,
    @Body() dto: ContactDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ContactLinkDto> {
    res.setHeader('Cache-Control', 'no-store');
    return this.annonces.contactLink(id, dto.canal, this.config.webPublicUrl);
  }

  /**
   * Crée une annonce, au statut « En attente » de modération (jamais publiée sans validation).
   * Les photos sont envoyées avant (POST /uploads/signature puis envoi direct).
   */
  @Post('annonces')
  @Auth()
  @ApiCreatedResponse({ type: AnnonceCreeeDto })
  @ApiBadRequestResponse({ description: 'Champs invalides : détail par champ dans `errors`, en français' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnnonceDto): Promise<AnnonceCreee> {
    return this.annonces.create(user.id, dto);
  }

  /**
   * Modifie une annonce (propriétaire uniquement). Seuls les champs envoyés changent ; les photos envoyées
   * remplacent les anciennes. L'annonce repasse « En attente » et le motif de rejet est effacé.
   */
  @Patch('annonces/:id')
  @Auth()
  @ApiOkResponse({ type: AnnonceDetailDto })
  @ApiBadRequestResponse({ description: 'Champs invalides, ou aucune modification envoyée' })
  @ApiForbiddenResponse({ description: 'L’annonce appartient à un autre vendeur' })
  @ApiNotFoundResponse({ description: 'Annonce introuvable' })
  @ApiConflictResponse({ description: 'Annonce vendue : plus modifiable' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', annonceId) id: string,
    @Body() dto: UpdateAnnonceDto,
  ): Promise<AnnonceDetailDto> {
    return this.annonces.update(user.id, id, dto);
  }

  /** Annonces du vendeur connecté, plus récentes d'abord. */
  @Get('vendeur/annonces')
  @Auth()
  @ApiOkResponse({ type: [MonAnnonceDto] })
  mine(@CurrentUser() user: AuthUser): Promise<MonAnnonce[]> {
    return this.annonces.listMine(user.id);
  }

  /** Détail complet d'une de mes annonces (formulaire de modification), téléphone compris. */
  @Get('vendeur/annonces/:id')
  @Auth()
  @ApiOkResponse({ type: AnnonceDetailDto })
  @ApiForbiddenResponse({ description: 'L’annonce appartient à un autre vendeur' })
  @ApiNotFoundResponse({ description: 'Annonce introuvable' })
  detail(@CurrentUser() user: AuthUser, @Param('id', annonceId) id: string): Promise<AnnonceDetailDto> {
    return this.annonces.getMine(user.id, id);
  }
}

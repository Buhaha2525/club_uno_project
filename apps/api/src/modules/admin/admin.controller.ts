import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser } from '../../common/auth/decorators';
import { AnnonceStatut, Role } from '../../common/enums';
import { ANNONCE_MESSAGES } from '../annonces/annonces.service';
import {
  ModerationResultDto,
  PageAdminAnnoncesDto,
  QueryAdminAnnoncesDto,
  RejeterDto,
} from '../annonces/dto/moderation.dto';
import { ModerationService } from '../annonces/moderation.service';
import { VuesService } from '../annonces/vues.service';
import { UsersService } from '../users/users.service';
import { AdminCategoriesService, CATEGORIE_MESSAGES } from '../categories/admin-categories.service';
import { AdminCategoryDto, CreateCategoryDto, UpdateCategoryDto } from '../categories/dto/admin-category.dto';
import { AdminUsersService, VENDEUR_MESSAGES } from './admin-users.service';
import { PageAdminVendeursDto, QueryAdminUsersDto, StatutVendeurDto } from './dto/admin-users.dto';

const annonceId = new ParseUUIDPipe({
  exceptionFactory: () => new NotFoundException({ code: 'ANNONCE_NOT_FOUND', message: ANNONCE_MESSAGES.notFound }),
});

const categorieId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new NotFoundException({ code: 'CATEGORIE_INTROUVABLE', message: CATEGORIE_MESSAGES.introuvable }),
});
const userId = new ParseUUIDPipe({
  exceptionFactory: () => new NotFoundException({ code: 'COMPTE_INTROUVABLE', message: VENDEUR_MESSAGES.introuvable }),
});

/** Back-office — toutes les routes sont réservées aux administrateurs. */
@ApiTags('Administration')
@ApiForbiddenResponse({ description: 'Réservé aux administrateurs' })
@Controller('admin')
@Auth(Role.ADMIN)
export class AdminController {
  constructor(
    private readonly users: UsersService,
    private readonly vues: VuesService,
    private readonly moderation: ModerationService,
    private readonly categories: AdminCategoriesService,
    private readonly vendeurs: AdminUsersService,
  ) {}

  /** Compteurs de l'écran de modération (complétés par US-24). */
  @Get('stats')
  async stats() {
    const [parStatut, annonces, vuesTotal] = await Promise.all([
      this.users.countByStatut(),
      this.moderation.compteParStatut(),
      this.vues.total(),
    ]);
    return {
      vendeurs: {
        total: Object.values(parStatut).reduce((a, b) => a + b, 0),
        actifs: parStatut.ACTIF,
        enAttenteVerification: parStatut.EN_ATTENTE_OTP,
        suspendus: parStatut.SUSPENDU,
      },
      annonces: {
        enAttente: annonces[AnnonceStatut.EN_ATTENTE],
        actives: annonces[AnnonceStatut.ACTIVE],
        vendues: annonces[AnnonceStatut.VENDUE],
        archivees: annonces[AnnonceStatut.ARCHIVEE],
        rejetees: annonces[AnnonceStatut.REJETEE],
        vuesTotal,
      },
    };
  }

  /**
   * File de modération (US-20) : annonces en attente, les plus anciennes d'abord, avec photos, description
   * et vendeur (sans son numéro). `?statut=` pour consulter les autres statuts (récentes d'abord).
   */
  @Get('annonces')
  @ApiOkResponse({ type: PageAdminAnnoncesDto })
  annonces(@Query() query: QueryAdminAnnoncesDto): Promise<PageAdminAnnoncesDto> {
    return this.moderation.list(query);
  }

  /** Valider en un clic : l'annonce passe en ligne, publiée maintenant. */
  @Post('annonces/:id/valider')
  @HttpCode(200)
  @ApiOkResponse({ type: ModerationResultDto })
  @ApiNotFoundResponse({ description: 'Annonce introuvable' })
  @ApiConflictResponse({ description: 'Annonce déjà traitée (plus en attente)' })
  valider(@CurrentUser() admin: AuthUser, @Param('id', annonceId) id: string): Promise<ModerationResultDto> {
    return this.moderation.moderate(admin, id, 'valider');
  }

  /** Rejeter avec un motif (obligatoire), que le vendeur verra dans son espace. */
  @Post('annonces/:id/rejeter')
  @HttpCode(200)
  @ApiOkResponse({ type: ModerationResultDto })
  @ApiBadRequestResponse({ description: 'Motif absent ou trop long' })
  @ApiNotFoundResponse({ description: 'Annonce introuvable' })
  @ApiConflictResponse({ description: 'Annonce déjà traitée (plus en attente)' })
  rejeter(
    @CurrentUser() admin: AuthUser,
    @Param('id', annonceId) id: string,
    @Body() dto: RejeterDto,
  ): Promise<ModerationResultDto> {
    return this.moderation.moderate(admin, id, 'rejeter', dto.motif);
  }

  /** Toutes les catégories, masquées comprises, avec leur nombre d'annonces (US-22). */
  @Get('categories')
  @ApiOkResponse({ type: [AdminCategoryDto] })
  listCategories(): Promise<AdminCategoryDto[]> {
    return this.categories.list();
  }

  /** Nouvelle catégorie : slug généré à partir du nom, placée en dernier, visible. */
  @Post('categories')
  @ApiCreatedResponse({ type: AdminCategoryDto })
  @ApiConflictResponse({ description: 'Une catégorie porte déjà ce nom' })
  createCategory(@CurrentUser() admin: AuthUser, @Body() dto: CreateCategoryDto): Promise<AdminCategoryDto> {
    return this.categories.create(admin, dto.nom);
  }

  /** Renommer, changer l'ordre, masquer / afficher (une catégorie ne se supprime pas : on la masque). */
  @Patch('categories/:id')
  @ApiOkResponse({ type: AdminCategoryDto })
  @ApiNotFoundResponse({ description: 'Catégorie introuvable' })
  @ApiConflictResponse({ description: 'Une autre catégorie porte déjà ce nom' })
  updateCategory(
    @CurrentUser() admin: AuthUser,
    @Param('id', categorieId) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<AdminCategoryDto> {
    return this.categories.update(admin, id, dto);
  }

  /** Vendeurs (numéro masqué), avec leur nombre d'annonces ; recherche par nom, ville ou numéro complet. */
  @Get('users')
  @ApiOkResponse({ type: PageAdminVendeursDto })
  listUsers(@Query() query: QueryAdminUsersDto): Promise<PageAdminVendeursDto> {
    return this.vendeurs.list(query);
  }

  /** Suspendre (le vendeur ne peut plus se connecter, ses annonces quittent le catalogue) ou réactiver. */
  @Patch('users/:id/statut')
  @ApiForbiddenResponse({ description: 'Compte administrateur : intouchable' })
  @ApiNotFoundResponse({ description: 'Compte introuvable' })
  @ApiConflictResponse({ description: 'Déjà dans ce statut, ou compte non vérifié' })
  setUserStatut(@CurrentUser() admin: AuthUser, @Param('id', userId) id: string, @Body() dto: StatutVendeurDto) {
    return this.vendeurs.setStatut(admin, id, dto.statut);
  }

  /** Suppression définitive du compte, de ses annonces et de leurs photos. */
  @Delete('users/:id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Compte supprimé' })
  @ApiForbiddenResponse({ description: 'Compte administrateur : intouchable' })
  @ApiNotFoundResponse({ description: 'Compte introuvable' })
  removeUser(@CurrentUser() admin: AuthUser, @Param('id', userId) id: string): Promise<void> {
    return this.vendeurs.remove(admin, id);
  }
}

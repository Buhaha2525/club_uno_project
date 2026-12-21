import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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

const annonceId = new ParseUUIDPipe({
  exceptionFactory: () => new NotFoundException({ code: 'ANNONCE_NOT_FOUND', message: ANNONCE_MESSAGES.notFound }),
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
}

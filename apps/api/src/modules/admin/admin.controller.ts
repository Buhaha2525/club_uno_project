import { Controller, Get } from '@nestjs/common';
import { Auth } from '../../common/auth/decorators';
import { Role } from '../../common/enums';
import { UsersService } from '../users/users.service';
import { ApiTags } from '@nestjs/swagger';

/** Back-office — toutes les routes sont réservées aux administrateurs. */
@ApiTags('Administration')
@Controller('admin')
@Auth(Role.ADMIN)
export class AdminController {
  constructor(private readonly users: UsersService) {}

  /** Premiers indicateurs (complétés par US-24 avec les annonces et les vues). */
  @Get('stats')
  async stats() {
    const parStatut = await this.users.countByStatut();
    return {
      vendeurs: {
        total: Object.values(parStatut).reduce((a, b) => a + b, 0),
        actifs: parStatut.ACTIF,
        enAttenteVerification: parStatut.EN_ATTENTE_OTP,
        suspendus: parStatut.SUSPENDU,
      },
    };
  }
}

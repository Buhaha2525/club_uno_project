import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser } from '../../common/auth/decorators';
import { AuthService, MeResult, RegisterResult, SessionResult } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto, VerifyOtpDto } from './dto/verify-otp.dto';
import { ApiTags } from '@nestjs/swagger';

/** Limite par adresse IP (AUTH_RATE_LIMIT_PER_MINUTE), en plus des limites par numéro du service OTP. */
@ApiTags('Authentification')
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** US-01 — création d'un compte vendeur (statut EN_ATTENTE_OTP) + envoi du code */
  @Post('register')
  @HttpCode(201)
  register(@Body() dto: RegisterDto): Promise<RegisterResult> {
    return this.auth.register(dto);
  }

  /** US-02 — vérification du code SMS → compte ACTIF + JWT */
  @Post('verify-otp')
  @HttpCode(200)
  verifyOtp(@Body() dto: VerifyOtpDto): Promise<SessionResult> {
    return this.auth.verifyOtp(dto);
  }

  /** US-02 — renvoi d'un code (45 s minimum entre deux renvois, 5 codes par heure) */
  @Post('resend-otp')
  @HttpCode(200)
  @Throttle({ default: { limit: () => Number(process.env.RESEND_RATE_LIMIT_PER_MINUTE ?? 5), ttl: 60_000 } })
  resendOtp(@Body() dto: ResendOtpDto) {
    return this.auth.resendOtp(dto.telephone);
  }

  /** US-03 — connexion (10 tentatives par minute et par adresse IP) */
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: () => Number(process.env.LOGIN_RATE_LIMIT_PER_MINUTE ?? 10), ttl: 60_000 } })
  login(@Body() dto: LoginDto): Promise<SessionResult> {
    return this.auth.login(dto);
  }

  /** US-03 — profil de l'utilisateur connecté */
  @Get('me')
  @Auth()
  me(@CurrentUser() user: AuthUser): Promise<MeResult> {
    return this.auth.me(user.id);
  }
}

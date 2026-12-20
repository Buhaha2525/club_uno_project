import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService, RegisterResult, SessionResult } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { ResendOtpDto, VerifyOtpDto } from './dto/verify-otp.dto';

/** Limite par adresse IP (AUTH_RATE_LIMIT_PER_MINUTE), en plus des limites par numéro du service OTP. */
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
}

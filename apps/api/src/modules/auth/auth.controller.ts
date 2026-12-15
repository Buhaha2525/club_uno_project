import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthService, RegisterResult } from './auth.service';
import { RegisterDto } from './dto/register.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** US-01 — création d'un compte vendeur (statut EN_ATTENTE_OTP) */
  @Post('register')
  @HttpCode(201)
  register(@Body() dto: RegisterDto): Promise<RegisterResult> {
    return this.auth.register(dto);
  }
}

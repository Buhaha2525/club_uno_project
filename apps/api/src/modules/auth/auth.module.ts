import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CLOCK, systemClock } from '../../common/clock';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpCode } from './otp-code.entity';
import { OtpService } from './otp.service';

@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([OtpCode]),
    JwtModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => ({ secret: c.jwt.secret, signOptions: { expiresIn: c.jwt.expiresIn as never } }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => [{ ttl: 60_000, limit: c.authRateLimitPerMinute }],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OtpService, { provide: CLOCK, useValue: systemClock }],
})
export class AuthModule {}

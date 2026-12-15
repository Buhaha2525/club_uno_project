import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoggingOtpSender, OtpSender } from './otp-sender';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [AuthService, { provide: OtpSender, useClass: LoggingOtpSender }],
})
export class AuthModule {}

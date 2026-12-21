import { Module } from '@nestjs/common';
import { AnnoncesModule } from '../annonces/annonces.module';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';

@Module({ imports: [AuthModule, AnnoncesModule], controllers: [AdminController] })
export class AdminModule {}

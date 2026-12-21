import { DataSource } from 'typeorm';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CategoriesModule } from '../categories/categories.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AnnoncesController } from './annonces.controller';
import { AnnoncesService } from './annonces.service';
import { VuesService } from './vues.service';
import { ModerationService } from './moderation.service';

@Module({
  imports: [AuthModule, CategoriesModule, UploadsModule],
  controllers: [AnnoncesController],
  // Fabrique : le 3e paramètre de VuesService (horloge) est réservé aux tests.
  providers: [
    AnnoncesService,
    ModerationService,
    {
      provide: VuesService,
      inject: [DataSource, APP_CONFIG],
      useFactory: (db: DataSource, c: AppConfig) => new VuesService(db, c),
    },
  ],
  exports: [AnnoncesService, VuesService, ModerationService],
})
export class AnnoncesModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from './config/config.module';
import { databaseOptions } from './config/database';
import { AdminModule } from './modules/admin/admin.module';
import { AnnoncesModule } from './modules/annonces/annonces.module';
import { AuthModule } from './modules/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { HealthModule } from './modules/health/health.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PartageModule } from './modules/partage/partage.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { EventsModule } from './common/events/domain-events';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forRootAsync({ useFactory: () => databaseOptions() }),
    EventsModule,
    NotificationsModule,
    AuthModule,
    AdminModule,
    CategoriesModule,
    HealthModule,
    UploadsModule,
    AnnoncesModule,
    PartageModule,
  ],
})
export class AppModule {}

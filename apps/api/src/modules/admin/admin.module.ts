import { Module } from '@nestjs/common';
import { AnnoncesModule } from '../annonces/annonces.module';
import { AuthModule } from '../auth/auth.module';
import { CategoriesModule } from '../categories/categories.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminUsersService } from './admin-users.service';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, AnnoncesModule, CategoriesModule, UploadsModule],
  controllers: [AdminController],
  providers: [AdminUsersService],
})
export class AdminModule {}

import { Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/app.config';
import { AuthModule } from '../auth/auth.module';
import { CloudinaryPhotoStorage, LocalPhotoStorage, PHOTO_STORAGE } from './photo-storage';
import { UploadsController } from './uploads.controller';

@Module({
  imports: [AuthModule],
  controllers: [UploadsController],
  providers: [
    {
      provide: PHOTO_STORAGE,
      inject: [APP_CONFIG],
      useFactory: ({ photos }: AppConfig) =>
        photos.storage === 'cloudinary'
          ? new CloudinaryPhotoStorage(photos.cloudinary)
          : new LocalPhotoStorage(photos.dir, photos.publicUrl),
    },
  ],
  exports: [PHOTO_STORAGE],
})
export class UploadsModule {}

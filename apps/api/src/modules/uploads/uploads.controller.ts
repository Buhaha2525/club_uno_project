import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  Controller,
  ExceptionFilter,
  HttpCode,
  Inject,
  PayloadTooLargeException,
  Post,
  UploadedFile as Uploaded,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser } from '../../common/auth/decorators';
import {
  detectImageType,
  PHOTO_MAX_BYTES,
  PHOTO_STORAGE,
  PhotoStorage,
  StoredPhoto,
  UploadedFile,
} from './photo-storage';

export const UPLOAD_MESSAGES = {
  missing: 'Aucune photo reçue.',
  format: 'Format non accepté (JPEG, PNG ou WEBP).',
  tooLarge: 'Photo trop lourde (5 Mo maximum).',
};

/** Fichier refusé par la limite de taille de multer : même message en français que notre propre contrôle. */
@Catch(PayloadTooLargeException)
export class PhotoTooLargeFilter implements ExceptionFilter {
  catch(_e: PayloadTooLargeException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse()
      .status(413)
      .json({ statusCode: 413, code: 'PHOTO_TOO_LARGE', message: UPLOAD_MESSAGES.tooLarge });
  }
}

@ApiTags('Photos')
@Controller('uploads')
@UseFilters(PhotoTooLargeFilter)
export class UploadsController {
  constructor(@Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage) {}

  /** Envoie une photo d'annonce (une par requête, champ « photo »). Renvoie son URL et son identifiant. */
  @Post('photos')
  @HttpCode(201)
  @Auth()
  @Throttle({ default: { limit: () => Number(process.env.UPLOAD_RATE_LIMIT_PER_MINUTE ?? 30), ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { photo: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: PHOTO_MAX_BYTES + 1, files: 1 } }))
  async upload(@CurrentUser() user: AuthUser, @Uploaded() file?: UploadedFile): Promise<StoredPhoto> {
    if (!file) throw new BadRequestException({ code: 'PHOTO_MISSING', message: UPLOAD_MESSAGES.missing });
    if (file.size > PHOTO_MAX_BYTES)
      throw new PayloadTooLargeException({ code: 'PHOTO_TOO_LARGE', message: UPLOAD_MESSAGES.tooLarge });
    if (!detectImageType(file.buffer))
      throw new BadRequestException({ code: 'PHOTO_FORMAT', message: UPLOAD_MESSAGES.format });
    return this.storage.save(user.id, file);
  }
}

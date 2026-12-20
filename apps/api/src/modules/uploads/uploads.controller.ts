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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { LimiteGuard } from '../../common/throttle/throttle.guard';
import { AuthUser } from '../../common/auth/auth-user';
import { Auth, CurrentUser } from '../../common/auth/decorators';
import {
  detectImageType,
  LocalPhotoStorage,
  PHOTO_MAX_BYTES,
  PHOTO_STORAGE,
  PhotoStorage,
  StoredPhoto,
  UploadedFile,
  UploadTicket,
} from './photo-storage';

export const UPLOAD_MESSAGES = {
  missing: 'Aucune photo reçue.',
  format: 'Format non accepté (JPEG, PNG ou WEBP).',
  tooLarge: 'Photo trop lourde (5 Mo maximum).',
  external: 'Les photos sont envoyées directement au stockage : demandez une signature (POST /uploads/signature).',
};

const uploadLimit = { default: { limit: () => Number(process.env.UPLOAD_RATE_LIMIT_PER_MINUTE ?? 30), ttl: 60_000 } };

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
// LimiteGuard applique les @Throttle de ce contrôleur (sans lui, la limite était ignorée).
@UseGuards(LimiteGuard)
@Controller('uploads')
@UseFilters(PhotoTooLargeFilter)
export class UploadsController {
  constructor(@Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage) {}

  /**
   * Autorisation d'envoi d'une photo (US-07). Avec Cloudinary : champs signés pour un envoi direct
   * depuis le navigateur, valables une heure. En local : adresse de POST /uploads/photos.
   */
  @Post('signature')
  @HttpCode(200)
  @Auth()
  @Throttle(uploadLimit)
  signature(@CurrentUser() user: AuthUser): UploadTicket {
    return this.storage.ticket(user.id);
  }

  /** Stockage local uniquement : envoie une photo (une par requête, champ « photo »). */
  @Post('photos')
  @HttpCode(201)
  @Auth()
  @Throttle(uploadLimit)
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { photo: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: PHOTO_MAX_BYTES + 1, files: 1 } }))
  async upload(@CurrentUser() user: AuthUser, @Uploaded() file?: UploadedFile): Promise<StoredPhoto> {
    if (!(this.storage instanceof LocalPhotoStorage))
      throw new BadRequestException({ code: 'PHOTO_STORAGE_EXTERNAL', message: UPLOAD_MESSAGES.external });
    if (!file) throw new BadRequestException({ code: 'PHOTO_MISSING', message: UPLOAD_MESSAGES.missing });
    if (file.size > PHOTO_MAX_BYTES)
      throw new PayloadTooLargeException({ code: 'PHOTO_TOO_LARGE', message: UPLOAD_MESSAGES.tooLarge });
    if (!detectImageType(file.buffer))
      throw new BadRequestException({ code: 'PHOTO_FORMAT', message: UPLOAD_MESSAGES.format });
    return this.storage.save(user.id, file);
  }
}

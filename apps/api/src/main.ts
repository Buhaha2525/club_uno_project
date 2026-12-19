import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { buildValidationPipe } from './common/validation.pipe';
import { loadConfig } from './config/app.config';
import { setupSwagger, swaggerEnabled } from './config/swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Derrière un proxy (Railway, Nginx…) : nécessaire pour limiter par la vraie adresse IP du client.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.enableCors({ origin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',') });
  app.useGlobalPipes(buildValidationPipe());
  const { photos } = loadConfig();
  if (photos.storage === 'local') {
    // Photos stockées sur le disque en développement (PHOTO_STORAGE=local) : servies en lecture seule.
    app.useStaticAssets(resolve(photos.dir), {
      prefix: '/uploads/',
      index: false,
      dotfiles: 'deny',
      maxAge: '7d',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    });
  }
  app.enableShutdownHooks();
  if (swaggerEnabled()) setupSwagger(app);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();

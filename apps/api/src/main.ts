import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { buildValidationPipe } from './common/validation.pipe';
import { setupSwagger, swaggerEnabled } from './config/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Derrière un proxy (Railway, Nginx…) : nécessaire pour limiter par la vraie adresse IP du client.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.enableCors({ origin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',') });
  app.useGlobalPipes(buildValidationPipe());
  app.enableShutdownHooks();
  if (swaggerEnabled()) setupSwagger(app);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();

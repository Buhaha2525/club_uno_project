import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Swagger activé par défaut hors production ; SWAGGER_ENABLED=true|false pour forcer. */
export function swaggerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SWAGGER_ENABLED === 'true') return true;
  if (env.SWAGGER_ENABLED === 'false') return false;
  return env.NODE_ENV !== 'production';
}

/** Documentation interactive de l'API : http://localhost:3000/docs (JSON : /docs-json). */
export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('SecondTech Sn — API')
    .setDescription(
      'API de la place de marché SecondTech Sn. Les routes vendeur et admin demandent un jeton : ' +
        'POST /auth/login puis bouton « Authorize » avec le accessToken.',
    )
    .setVersion('V1')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
    customSiteTitle: 'SecondTech Sn — API',
    swaggerOptions: { persistAuthorization: true },
  });
}

import {
  StandardSchemaValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpErrorFilter } from './common/http-error.filter';
import type { Env } from './config/env';

/**
 * Configuração HTTP partilhada por main.ts e pelos testes e2e (que não correm main.ts):
 * prefixo, validação, formato dos erros, CORS e proxies.
 */
export function configureApp(app: INestApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // /api/opportunities, /api/auth/login, ...; as sondas ficam na raiz
  app.setGlobalPrefix('api', { exclude: ['health', 'ready'] });

  // Valida os parâmetros que declaram `schema` (Zod); erros → 400 com a lista de problemas
  app.useGlobalPipes(new StandardSchemaValidationPipe());

  // Todos os erros como { statusCode, message, error }, com a mensagem em português
  app.useGlobalFilters(new HttpErrorFilter());

  // Só as origens configuradas: `origin: true` deixaria qualquer site chamar a API em nome do utilizador
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
  });

  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy > 0)
    (app as NestExpressApplication).set('trust proxy', trustProxy);

  app.enableShutdownHooks();
}

/** Documentação OpenAPI em /api/docs (JSON em /api/docs-json). */
export function setupSwagger(app: INestApplication) {
  const document = new DocumentBuilder()
    .setTitle('Kamba Konecta API')
    .setDescription(
      'Plataforma de voluntariado: oportunidades, candidaturas e contas.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'docs',
    app,
    () => SwaggerModule.createDocument(app, document),
    { useGlobalPrefix: true },
  );
}

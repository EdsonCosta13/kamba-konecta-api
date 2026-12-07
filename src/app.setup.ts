import {
  StandardSchemaValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpErrorFilter } from './common/http-error.filter';
import { zodOpenApiConverter } from './common/openapi';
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

const API_DESCRIPTION = `
API REST da plataforma de voluntariado **Kamba Konecta**, para Angola: contas, oportunidades de voluntariado e candidaturas.

### Experimentar com sessão

1. Em \`POST /api/auth/login\`, carregar em **Try it out** e **Execute**. O exemplo já traz a conta de demonstração \`voluntario@example.com\`; a da organização é \`organizacao@example.com\`. As duas têm a palavra-passe \`kamba2026\` e são criadas por \`npm run seed\`.
2. Copiar o \`accessToken\` da resposta, carregar em **Authorize** e colá-lo. Dura 15 minutos.

### Sessão

O registo e o login devolvem uma sessão: a conta, um access token (JWT, 15 minutos) e um refresh token (30 dias). O access token vai no cabeçalho \`Authorization: Bearer …\`. O refresh token serve **uma só vez**: \`POST /api/auth/refresh\` troca-o por um par novo, e um refresh token já trocado que volte a aparecer termina a sessão inteira. O papel e a organização da conta lêem-se em \`GET /api/auth/me\`, não do token.

### Erros

Todos com a forma \`{ statusCode, message, error }\` (o esquema \`ApiError\`), com \`message\` em português. Nos erros de validação (400), \`message\` é uma lista com um \`campo: problema\` por problema. Um recurso de outra conta responde **404**, como se não existisse; uma acção que o papel da conta não permite responde **403**. Um corpo com mais de 100 KB dá 413; um erro inesperado, 500 sem detalhes.

### Convenções

- JSON em \`camelCase\`. As datas das oportunidades viajam como \`AAAA-MM-DD\`; os instantes (\`createdAt\`, \`updatedAt\`), em ISO 8601 UTC. "Hoje" é o dia em Angola (\`Africa/Luanda\`).
- O \`id\` de uma oportunidade é um slug (\`limpeza-ilha-de-luanda\`); os outros ids são UUID.
- Um parâmetro de query vazio (\`?category=\`) conta como ausente.

### Limites de pedidos

Login, registo e renovação: 10 por minuto e por IP, somados. O resto: 100 por minuto (\`THROTTLE_LIMIT\`), por conta, ou por IP nas rotas públicas. Cada resposta traz \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` e \`X-RateLimit-Reset\`; acima do limite, 429 com \`Retry-After\`. As sondas \`/health\` e \`/ready\` não têm limite.

Este documento em JSON, para gerar clientes: [\`/api/docs-json\`](/api/docs-json).
`;

/** Documentação OpenAPI em /api/docs (JSON em /api/docs-json). */
export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Kamba Konecta API')
    .setDescription(API_DESCRIPTION.trim())
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description:
        'O `accessToken` de `POST /api/auth/login` ou `/register`. Dura 15 minutos.',
    })
    .addTag('auth', 'Contas e sessão: registo, login, renovação e logout.')
    .addTag('catalog', 'Os valores fixos: as causas e as 21 províncias.')
    .addTag(
      'opportunities',
      'Pesquisar, publicar, editar e apagar oportunidades de voluntariado.',
    )
    .addTag(
      'applications',
      'Candidaturas: o voluntário candidata-se e cancela; a organização confirma, recusa e conclui com as horas.',
    )
    .addTag('stats', 'Os números da página inicial e do painel.')
    .addTag(
      'health',
      'Sondas para o orquestrador ou o balanceador, fora de `/api`.',
    )
    .build();
  SwaggerModule.setup(
    'docs',
    app,
    () =>
      SwaggerModule.createDocument(app, config, {
        standardSchemaConverter: zodOpenApiConverter,
      }),
    {
      useGlobalPrefix: true,
      customSiteTitle: 'Kamba Konecta API · Documentação',
      swaggerOptions: {
        // O token colado em Authorize sobrevive a um recarregamento da página
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
      },
    },
  );
}

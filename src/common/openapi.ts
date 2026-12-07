import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiParam,
  ApiResponse,
  type ApiResponseExamples,
  type StandardSchemaConverter,
} from '@nestjs/swagger';
import { z } from 'zod';
import { MESSAGES } from './http-error.filter';
import { OPPORTUNITY_ID_PATTERN } from './schemas';

// Peças partilhadas da documentação OpenAPI (/api/docs): o corpo dos erros, os decoradores
// das respostas de erro e dos ids no caminho, e o conversor dos esquemas Zod.

/** O corpo de todos os erros, como o HttpErrorFilter o escreve. */
export const apiErrorSchema = z
  .strictObject({
    statusCode: z
      .number()
      .int()
      .meta({ description: 'O código HTTP da resposta', example: 404 }),
    message: z.union([z.string(), z.array(z.string())]).meta({
      description:
        'Em português, pronta a mostrar. Nos erros de validação (400), uma lista com um `campo: problema` por problema.',
      example: 'Oportunidade não encontrada',
    }),
    error: z
      .string()
      .meta({ description: 'O nome do código HTTP', example: 'Not Found' }),
  })
  .meta({ id: 'ApiError', description: 'O corpo de todos os erros.' });

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429;

const STATUS_NAMES: Record<ErrorStatus, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  429: 'Too Many Requests',
};

type Headers = Record<
  string,
  { description: string; schema: { type: 'string' | 'integer' } }
>;

function errorResponse(
  status: ErrorStatus,
  description: string,
  messages: (string | string[])[],
  headers?: Headers,
) {
  const examples: Record<string, ApiResponseExamples> = {};
  for (const message of messages) {
    // Um exemplo por mensagem; o nome é a mensagem, ou "Dados inválidos" para uma lista
    const summary = Array.isArray(message) ? 'Dados inválidos' : message;
    examples[summary] = {
      summary,
      value: { statusCode: status, message, error: STATUS_NAMES[status] },
    };
  }
  return ApiResponse({
    status,
    description,
    standardSchema: apiErrorSchema,
    ...(headers && { headers }),
    ...(messages.length > 0 && { examples }),
  });
}

/**
 * Uma resposta de erro, com um exemplo por mensagem possível. Várias chamadas com o mesmo
 * código na mesma rota juntam-se: as descrições e os exemplos.
 */
export function ApiErrorResponse(
  status: ErrorStatus,
  description: string,
  ...messages: (string | string[])[]
) {
  return errorResponse(status, description, messages);
}

/** 400 de um corpo inválido: a lista de problemas, ou um corpo que não é JSON. */
export function ApiInvalidBody(...example: string[]) {
  return errorResponse(
    400,
    'Corpo inválido: `message` lista todos os problemas, cada um com o campo à frente. Um corpo que não é JSON também dá 400.',
    [example, MESSAGES.invalidJson],
  );
}

/** 400 de parâmetros de query inválidos. */
export function ApiInvalidQuery(...example: string[]) {
  return errorResponse(
    400,
    'Parâmetros inválidos: `message` lista todos os problemas, cada um com o parâmetro à frente.',
    [example],
  );
}

/** Rota com sessão: o cadeado no Swagger UI e o 401. */
export function ApiSession() {
  return applyDecorators(
    ApiBearerAuth(),
    errorResponse(
      401,
      'Sem token, ou com um token inválido, expirado ou de uma sessão terminada. Renovar a sessão em `POST /api/auth/refresh`, ou entrar outra vez.',
      [MESSAGES.missingCredentials, MESSAGES.invalidSession],
      {
        'WWW-Authenticate': {
          description:
            '`Bearer realm="api"` sem token; com `error="invalid_token"` quando o token não serve.',
          schema: { type: 'string' },
        },
      },
    ),
  );
}

/** Rota de um só papel: as contas do outro papel recebem 403. */
export function ApiRole(role: 'voluntário' | 'organização') {
  return errorResponse(403, `A conta não é de ${role}.`, [MESSAGES.forbidden]);
}

/** Em cada controller com limite de pedidos (todos menos as sondas). */
export function ApiRateLimited() {
  return errorResponse(
    429,
    'Demasiados pedidos (os limites estão na descrição geral da API).',
    [MESSAGES.tooManyRequests],
    {
      'Retry-After': {
        description: 'Segundos até poder tentar outra vez',
        schema: { type: 'integer' },
      },
    },
  );
}

/** O `:id` de uma oportunidade: o slug. */
export function ApiOpportunityId() {
  return ApiParam({
    name: 'id',
    description:
      'O id da oportunidade (o slug dos URLs). Um id que não existe, ou mal formado, dá 404.',
    example: 'limpeza-ilha-de-luanda',
    schema: { type: 'string', pattern: OPPORTUNITY_ID_PATTERN.source },
  });
}

/** O `:id` de uma candidatura: um UUID. */
export function ApiApplicationId() {
  return ApiParam({
    name: 'id',
    description:
      'O id da candidatura. Um id que não existe, de outra conta ou mal formado dá 404.',
    schema: { type: 'string', format: 'uuid' },
  });
}

// Formatos que já dizem tudo: a expressão regular que o Zod lhes junta é só ruído
const SELF_DESCRIBING_FORMATS = new Set(['date', 'date-time', 'uuid', 'email']);

function isZodSchema(schema: unknown): schema is z.ZodType {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    '~standard' in schema &&
    (schema as z.ZodType)['~standard'].vendor === 'zod'
  );
}

/**
 * Converte os esquemas Zod (corpos, queries e respostas) como o conversor do @nestjs/swagger
 * (`target: 'openapi-3.0'`, os esquemas com `id` em `components.schemas`), sem o ruído: os
 * limites ±(2^53 − 1) que o Zod põe em todos os inteiros e as expressões regulares dos
 * formatos `date`, `date-time`, `uuid` e `email`. Os outros esquemas seguem o conversor por omissão.
 */
export const zodOpenApiConverter: StandardSchemaConverter = (
  schema,
  { schemaType },
) => {
  if (!isZodSchema(schema)) return undefined;
  const {
    definitions,
    $defs,
    $schema: _ignored,
    ...root
  } = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: schemaType,
    override: ({ jsonSchema }) => {
      if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER)
        delete jsonSchema.minimum;
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER)
        delete jsonSchema.maximum;
      if (jsonSchema.format && SELF_DESCRIBING_FORMATS.has(jsonSchema.format))
        delete jsonSchema.pattern;
    },
  });
  return { schema: root, components: definitions ?? $defs ?? {} };
};

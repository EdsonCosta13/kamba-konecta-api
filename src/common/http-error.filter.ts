import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { STATUS_CODES } from 'node:http';

/** O único 401 da própria API; os outros vêm do guard de autenticação, em inglês. */
export const INVALID_CREDENTIALS_MESSAGE = 'Email ou palavra-passe incorrectos';

// Mensagens em português para os erros que os pacotes (autenticação, autorização, limite de
// pedidos, Express) produzem em inglês. As da própria API já estão em português.
// Exportadas para os exemplos da documentação OpenAPI.
export const MESSAGES = {
  missingCredentials: 'Precisas de iniciar sessão para fazer isto',
  invalidSession: 'Sessão inválida ou expirada: inicia sessão outra vez',
  forbidden: 'A tua conta não tem permissão para fazer isto',
  routeNotFound: 'Rota não encontrada',
  invalidJson: 'O corpo do pedido não é JSON válido',
  payloadTooLarge: 'O corpo do pedido é demasiado grande',
  tooManyRequests: 'Demasiados pedidos: tenta outra vez daqui a pouco',
  internal: 'Erro interno do servidor',
} as const;

type Message = string | string[];

interface ErrorBody {
  statusCode: number;
  message: Message;
  error: string;
}

/**
 * Todos os erros com a mesma forma: `{ statusCode, message, error }`, `message` em português
 * (uma lista nos erros de validação) e `error` com o nome do estado HTTP. Os cabeçalhos que
 * quem lançou o erro já pôs (`WWW-Authenticate`, `Retry-After`) mantêm-se.
 */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      // Corpos que não são de erro do Nest (o /ready do Terminus): tal como vêm
      if (typeof body === 'object' && body !== null && !('message' in body)) {
        response.status(status).json(body);
        return;
      }
      const raw =
        typeof body === 'string'
          ? body
          : ((body as { message?: Message }).message ?? exception.message);
      const code =
        typeof body === 'object' && body !== null
          ? (body as { errorCode?: unknown }).errorCode
          : undefined;
      response
        .status(status)
        .json(errorBody(status, translate(status, raw, code)));
      return;
    }

    this.logger.error(
      exception instanceof Error
        ? (exception.stack ?? exception.message)
        : exception,
    );
    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(errorBody(HttpStatus.INTERNAL_SERVER_ERROR, MESSAGES.internal));
  }
}

function errorBody(statusCode: number, message: Message): ErrorBody {
  return { statusCode, message, error: STATUS_CODES[statusCode] ?? 'Error' };
}

function translate(status: number, message: Message, code: unknown): Message {
  switch (status) {
    case HttpStatus.UNAUTHORIZED:
      if (message === INVALID_CREDENTIALS_MESSAGE) return message;
      return code === 'missing_credentials'
        ? MESSAGES.missingCredentials
        : MESSAGES.invalidSession;
    case HttpStatus.FORBIDDEN:
      return MESSAGES.forbidden;
    case HttpStatus.TOO_MANY_REQUESTS:
      return MESSAGES.tooManyRequests;
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return MESSAGES.payloadTooLarge;
    case HttpStatus.NOT_FOUND:
      return typeof message === 'string' && /^Cannot [A-Z]+ /.test(message)
        ? MESSAGES.routeNotFound
        : message;
    case HttpStatus.BAD_REQUEST:
      // Os 400 da API trazem uma lista; um texto solto é do leitor de JSON do Express
      return typeof message === 'string' &&
        /JSON|Unexpected|position/i.test(message)
        ? MESSAGES.invalidJson
        : message;
    default:
      return status >= 500 ? MESSAGES.internal : message;
  }
}

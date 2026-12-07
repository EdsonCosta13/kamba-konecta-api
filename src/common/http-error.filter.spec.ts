import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ArgumentsHost,
} from '@nestjs/common';
import {
  HttpErrorFilter,
  INVALID_CREDENTIALS_MESSAGE,
} from './http-error.filter';

/** Corre o filtro e devolve o estado e o corpo que mandou. */
function run(exception: unknown) {
  const sent: { status?: number; body?: unknown } = {};
  const response = {
    headersSent: false,
    status(code: number) {
      sent.status = code;
      return this;
    },
    json(body: unknown) {
      sent.body = body;
      return this;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new HttpErrorFilter().catch(exception, host);
  return sent;
}

describe('HttpErrorFilter', () => {
  beforeAll(() => {
    // O filtro regista os erros inesperados: aqui não interessa vê-los
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterAll(() => jest.restoreAllMocks());

  it('mantém as mensagens da API e a lista dos erros de validação', () => {
    expect(run(new ConflictException('Vagas esgotadas'))).toEqual({
      status: 409,
      body: { statusCode: 409, message: 'Vagas esgotadas', error: 'Conflict' },
    });
    expect(run(new BadRequestException(['date: inválida'])).body).toEqual({
      statusCode: 400,
      message: ['date: inválida'],
      error: 'Bad Request',
    });
    expect(
      run(new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE)).body,
    ).toMatchObject({
      message: INVALID_CREDENTIALS_MESSAGE,
    });
    expect(
      run(new NotFoundException('Oportunidade não encontrada')).body,
    ).toMatchObject({
      message: 'Oportunidade não encontrada',
    });
  });

  it('traduz as mensagens dos pacotes', () => {
    const missing = new HttpException(
      {
        statusCode: 401,
        message: 'Unauthorized',
        errorCode: 'missing_credentials',
      },
      401,
    );
    expect(run(missing).body).toEqual({
      statusCode: 401,
      message: 'Precisas de iniciar sessão para fazer isto',
      error: 'Unauthorized',
    });
    expect(
      run(new UnauthorizedException('Refresh token reused')).body,
    ).toMatchObject({
      message: 'Sessão inválida ou expirada: inicia sessão outra vez',
    });
    expect(run(new ForbiddenException()).body).toMatchObject({
      message: 'A tua conta não tem permissão para fazer isto',
    });
    expect(
      run(new NotFoundException('Cannot GET /api/xpto')).body,
    ).toMatchObject({
      message: 'Rota não encontrada',
    });
    expect(
      run(new HttpException('ThrottlerException: Too Many Requests', 429)).body,
    ).toEqual({
      statusCode: 429,
      message: 'Demasiados pedidos: tenta outra vez daqui a pouco',
      error: 'Too Many Requests',
    });
  });

  it('um erro inesperado é um 500 sem pormenores', () => {
    expect(run(new Error('password_hash = abc')).body).toEqual({
      statusCode: 500,
      message: 'Erro interno do servidor',
      error: 'Internal Server Error',
    });
  });

  it('deixa passar os corpos que não são de erro (o /ready do Terminus)', () => {
    const body = { status: 'error', error: { database: { status: 'down' } } };
    expect(run(new ServiceUnavailableException(body))).toEqual({
      status: 503,
      body,
    });
  });
});

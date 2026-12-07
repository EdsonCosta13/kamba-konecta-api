import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  INVALID_CREDENTIALS_MESSAGE,
  MESSAGES,
} from '../common/http-error.filter';
import {
  ApiErrorResponse,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi';
import { CredentialsThrottle } from '../rate-limit.module';
import { userResponseSchema, type AuthUser } from '../users/user.types';
import { sessionSchema, sessionTokensSchema } from './auth.response';
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type LoginRequest,
  type RefreshTokenRequest,
  type RegisterRequest,
} from './auth.schemas';
import { AuthService } from './auth.service';

const CREDENTIALS_LIMIT_NOTE =
  'Conta para o limite de 10 pedidos por minuto e por IP, somado com os outros pedidos de login, registo e renovação.';

@ApiTags('auth')
@ApiRateLimited()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Cria uma conta de voluntário ou de organização e devolve a sessão (RN-01 a RN-04). */
  @Post('register')
  @Public()
  @CredentialsThrottle()
  @ApiOperation({
    summary: 'Criar conta',
    description: `Cria uma conta de voluntário ou de organização e inicia sessão (RN-01 a RN-04). Numa conta \`organizacao\`, a organização é criada com o nome dado em \`name\`. ${CREDENTIALS_LIMIT_NOTE}`,
  })
  @ApiCreatedResponse({
    description: 'A conta criada e os tokens da sessão',
    standardSchema: sessionSchema,
  })
  @ApiInvalidBody(
    'email: Formato do endereço de e-mail inválido',
    'password: Demasiado pequeno: esperava que o texto tivesse >= 6 caracteres',
    'acceptTerms: Tens de aceitar os termos de utilização',
  )
  @ApiErrorResponse(
    409,
    'O email já tem conta',
    'Já existe uma conta com este email',
  )
  register(@Body({ schema: registerSchema }) body: RegisterRequest) {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  @Public()
  @CredentialsThrottle()
  @ApiOperation({
    summary: 'Entrar',
    description: `Com o email e a palavra-passe. A mesma resposta para um email sem conta e para uma palavra-passe errada (RN-05). ${CREDENTIALS_LIMIT_NOTE}`,
  })
  @ApiOkResponse({
    description: 'A conta e os tokens da sessão',
    standardSchema: sessionSchema,
  })
  @ApiInvalidBody('email: Formato do endereço de e-mail inválido')
  @ApiErrorResponse(
    401,
    'O email ou a palavra-passe estão errados',
    INVALID_CREDENTIALS_MESSAGE,
  )
  async login(@Body({ schema: loginSchema }) body: LoginRequest) {
    const user = await this.auth.verify(body.email, body.password);
    // A mesma resposta para email desconhecido e palavra-passe errada (RN-05)
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    return this.auth.startSession(user);
  }

  /** Troca um refresh token por um par novo. Cada refresh token serve uma vez (RN-06, RN-07). */
  @Post('refresh')
  @HttpCode(200)
  @Public()
  @CredentialsThrottle()
  @ApiOperation({
    summary: 'Renovar a sessão',
    description: `Troca o refresh token por um par novo (RN-06). O token enviado deixa de servir: **nunca enviar o mesmo duas vezes**, nem em dois pedidos ao mesmo tempo. Um refresh token já trocado que volte a aparecer termina a sessão inteira, incluindo os access tokens dela (RN-07). ${CREDENTIALS_LIMIT_NOTE}`,
  })
  @ApiOkResponse({
    description: 'O par de tokens novo',
    standardSchema: sessionTokensSchema,
  })
  @ApiInvalidBody('refreshToken: Campo obrigatório')
  @ApiErrorResponse(
    401,
    'O refresh token expirou, não existe, ou já tinha sido trocado (e a sessão terminou)',
    MESSAGES.invalidSession,
  )
  refresh(@Body({ schema: refreshTokenSchema }) body: RefreshTokenRequest) {
    return this.auth.refresh(body.refreshToken);
  }

  /** Termina a sessão deste dispositivo. 204 também para tokens desconhecidos (RN-08). */
  @Post('logout')
  @HttpCode(204)
  @Public()
  @ApiOperation({
    summary: 'Terminar sessão',
    description:
      'Termina a sessão do refresh token: ele e os access tokens dela deixam de servir logo (RN-08). Responde 204 também a um token desconhecido.',
  })
  @ApiNoContentResponse({ description: 'Sessão terminada' })
  @ApiInvalidBody('refreshToken: Campo obrigatório')
  async logout(
    @Body({ schema: refreshTokenSchema }) body: RefreshTokenRequest,
  ) {
    await this.auth.logout(body.refreshToken);
  }

  @Get('me')
  @Can.Anyone()
  @ApiSession()
  @ApiOperation({
    summary: 'A minha conta',
    description:
      'Lida da base de dados em cada pedido (RN-09): o papel e a organização vêm daqui, não do token.',
  })
  @ApiOkResponse({ standardSchema: userResponseSchema })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }
}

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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { INVALID_CREDENTIALS_MESSAGE } from '../common/http-error.filter';
import { CredentialsThrottle } from '../rate-limit.module';
import type { AuthUser } from '../users/user.types';
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  type LoginRequest,
  type RefreshTokenRequest,
  type RegisterRequest,
} from './auth.schemas';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Cria uma conta de voluntário ou de organização e devolve a sessão (RN-01 a RN-04). */
  @Post('register')
  @Public()
  @CredentialsThrottle()
  register(@Body({ schema: registerSchema }) body: RegisterRequest) {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  @Public()
  @CredentialsThrottle()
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
  refresh(@Body({ schema: refreshTokenSchema }) body: RefreshTokenRequest) {
    return this.auth.refresh(body.refreshToken);
  }

  /** Termina a sessão deste dispositivo. 204 também para tokens desconhecidos (RN-08). */
  @Post('logout')
  @HttpCode(204)
  @Public()
  async logout(
    @Body({ schema: refreshTokenSchema }) body: RefreshTokenRequest,
  ) {
    await this.auth.logout(body.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @Can.Anyone()
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }
}

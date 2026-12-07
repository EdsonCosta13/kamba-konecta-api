import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import type { AuthUser } from '../users/user.types';
import { UsersService } from '../users/users.service';
import { TypeOrmRefreshTokenStore } from './typeorm-refresh-token.store';

/**
 * `Authorization: Bearer <access token>`. Verifica o token com as opções `accessToken`
 * do AuthenticationModule e, em cada pedido:
 * - carrega a conta, com o papel e a organização de agora (RN-09): uma conta apagada deixa de entrar;
 * - recusa os tokens de uma sessão terminada (logout, refresh token reutilizado), sem esperar
 *   que expirem (RN-07, RN-08).
 * `null` é um 401 com `invalid_token`, que diz ao cliente para renovar ou entrar outra vez.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: TypeOrmRefreshTokenStore,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  async validate({ sub, sid }: JwtClaims): Promise<AuthUser | null> {
    if (!sub) return null;
    const [user, revoked] = await Promise.all([
      this.users.findAuthUser(sub),
      typeof sid === 'string'
        ? this.sessions.isSessionRevoked(sid)
        : Promise.resolve(false),
    ]);
    return revoked ? null : user;
  }
}

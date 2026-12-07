import { Injectable, NotFoundException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { randomUUID } from 'node:crypto';
import { initialsOf } from '../common/text';
import type { AuthUser, UserResponse } from '../users/user.types';
import { UsersService } from '../users/users.service';
import type { RegisterRequest } from './auth.schemas';

/** Os tokens de uma sessão: o access token (JWT) e o refresh token (opaco, de uso único). */
export interface SessionTokens {
  accessToken: string;
  /** Segundos até o access token expirar. */
  expiresIn: number;
  refreshToken: string;
}

/** Resposta do registo e do login: a conta e os tokens. */
export interface AuthSession extends SessionTokens {
  user: UserResponse;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /** Cria a conta (e a organização, numa conta `organizacao`) e inicia sessão. 409 se o email já existe. */
  async register(data: RegisterRequest): Promise<AuthSession> {
    const user = await this.users.create({
      name: data.name,
      email: data.email,
      passwordHash: await this.passwordHasher.hash(data.password),
      role: data.role,
      termsAcceptedAt: new Date(),
      organization:
        data.role === 'organizacao'
          ? { name: data.name, initials: initialsOf(data.name) }
          : undefined,
    });
    return this.startSession(user);
  }

  /** A conta, ou null quando o email ou a palavra-passe estão errados (sem dizer qual). */
  async verify(email: string, password: string): Promise<AuthUser | null> {
    const found = await this.users.findCredentials(email);
    // Sem conta, verify() compara com um hash fictício: o tempo de resposta não revela que emails existem
    const valid = await this.passwordHasher.verify(
      password,
      found?.passwordHash,
    );
    if (!valid || !found) return null;
    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return found.user;
  }

  async startSession(user: AuthUser): Promise<AuthSession> {
    // `sid` identifica a sessão em todos os access tokens dela, também nos renovados: quando
    // a sessão termina (logout, refresh token reutilizado), deixam de valer logo (JwtAuth)
    const tokens = await this.tokens.issue(user.id, {
      method: 'password',
      claims: { sid: randomUUID() },
    });
    return { user: await this.profile(user.id), ...pick(tokens) };
  }

  /** Troca um refresh token por um par novo; um token reutilizado termina a sessão (401). */
  async refresh(refreshToken: string): Promise<SessionTokens> {
    return pick(await this.tokens.refresh(refreshToken));
  }

  /** Termina a sessão do dispositivo. Um token desconhecido não dá erro (RN-08). */
  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  async profile(userId: string): Promise<UserResponse> {
    const profile = await this.users.findProfile(userId);
    if (!profile) throw new NotFoundException('Conta não encontrada');
    return profile;
  }
}

/** Só os campos do contrato, mesmo que o pacote passe a devolver outros. */
function pick(tokens: SessionTokens): SessionTokens {
  return {
    accessToken: tokens.accessToken,
    expiresIn: tokens.expiresIn,
    refreshToken: tokens.refreshToken,
  };
}

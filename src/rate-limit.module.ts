import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Env } from './config/env';

const MINUTE = 60_000;

/** Pedidos por minuto e por IP no login, no registo e na renovação de tokens, somados (RN-73). */
export const CREDENTIALS_LIMIT = 10;

/**
 * Limite das rotas que recebem palavras-passe ou tokens: 10 por minuto e por IP, contados em
 * conjunto (um contador para as três rotas), para não se poder tentar 10 vezes em cada uma.
 */
export const CredentialsThrottle = () =>
  Throttle({
    default: {
      limit: CREDENTIALS_LIMIT,
      ttl: MINUTE,
      getTracker: (req: { ip?: string }) => `ip:${req.ip}`,
      generateKey: (_context, tracker, name) =>
        `${name}:credentials:${tracker}`,
    },
  });

// Importado depois do AuthenticationModule: os guards globais correm pela ordem dos módulos,
// por isso aqui `req.user` já existe. O resto da API conta por conta, num só contador para
// todas as rotas: 100 por minuto e por conta, não por rota (RN-73). As rotas públicas
// (@Public()) não lêem o token, por isso contam por IP, com ou sem sessão.
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          { ttl: MINUTE, limit: config.get('THROTTLE_LIMIT', { infer: true }) },
        ],
        getTracker: (req: { user?: { id: string } | null; ip?: string }) =>
          req.user ? `user:${req.user.id}` : `ip:${req.ip}`,
        generateKey: (_context, tracker, name) => `${name}:api:${tracker}`,
        errorMessage: 'Demasiados pedidos: tenta outra vez daqui a pouco',
      }),
    }),
  ],
  providers: [
    // Provider próprio + useExisting: os testes podem substituí-lo com overrideProvider(ThrottlerGuard)
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard },
  ],
})
export class RateLimitModule {}

import { z } from 'zod';
import { userResponseSchema } from '../users/user.types';

const tokens = {
  accessToken: z.string().meta({
    description:
      'JWT para o cabeçalho `Authorization: Bearer …`. Não decifrar: a conta lê-se em `GET /api/auth/me`.',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOi…',
  }),
  expiresIn: z.number().int().meta({
    description: 'Segundos até o access token expirar',
    example: 900,
  }),
  refreshToken: z.string().meta({
    description:
      'De uso único e válido 30 dias: só para `POST /api/auth/refresh` e `/logout`. Reenviar um já trocado termina a sessão inteira (RN-07).',
    example: 'q_QBSjsz8BCvcm8htkYP5Q7r2mXcVd0aLkNw3uTfE9g',
  }),
};

/** Os tokens de uma sessão: o access token (JWT) e o refresh token (opaco, de uso único). */
export const sessionTokensSchema = z.strictObject(tokens).meta({
  id: 'SessionTokens',
  description:
    'Um par de tokens novo. O refresh token enviado deixa de servir.',
});
export type SessionTokens = z.infer<typeof sessionTokensSchema>;

/** Resposta do registo e do login: a conta e os tokens. */
export const sessionSchema = z
  .strictObject({ user: userResponseSchema, ...tokens })
  .meta({ id: 'Session', description: 'A conta e os tokens da sessão.' });
export type AuthSession = z.infer<typeof sessionSchema>;

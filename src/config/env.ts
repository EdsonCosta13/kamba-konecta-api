import type { Duration } from '@nestjs/authentication';
import { z } from 'zod';

// Mensagens de validação em português, para o .env e para os pedidos. Um campo em falta diz
// isso mesmo, em vez de "esperava um texto, recebeu um valor undefined"; as mensagens
// definidas num esquema continuam a ganhar.
z.config(z.locales.pt());
z.config({
  customError: (issue) =>
    issue.input === undefined ? 'Campo obrigatório' : undefined,
});

/** "15m", "30d", "6h": o formato de duração do pacote de autenticação. */
const duration = z
  .string()
  .regex(
    /^\d+(ms|s|m|h|d|w)$/,
    'Duração inválida: usa por exemplo 15m, 12h ou 30d',
  )
  .transform((value) => value as Duration);

// Variáveis de ambiente da API, validadas no arranque (ConfigModule) e pela CLI do TypeORM.
// Um valor em falta ou inválido impede o arranque com uma mensagem que diz qual é.
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3001),

  // Base de dados: DATABASE_URL, ou as variáveis DB_* em separado
  DATABASE_URL: z.string().optional(),
  DB_HOST: z.string().default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_USER: z.string().default('postgres'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().default('kamba_connect'),
  DB_SSL: z.stringbool().default(false),
  DB_LOGGING: z.stringbool().default(false),

  // Tokens: HS256 precisa de um segredo com pelo menos 32 bytes
  JWT_SECRET: z
    .string({ error: 'JWT_SECRET é obrigatório (ver .env.example)' })
    .refine(
      (value) => Buffer.byteLength(value) >= 32,
      'JWT_SECRET precisa de pelo menos 32 bytes',
    ),
  JWT_ACCESS_TTL: duration.default('15m'),
  JWT_REFRESH_TTL: duration.default('30d'),

  // Origens autorizadas a chamar a API a partir do navegador, separadas por vírgulas
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  // Proxies à frente da API (balanceador, nginx): 1 para um. Sem isto, req.ip é o do proxy.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

export type Env = z.infer<typeof envSchema>;

/** Só a base de dados: o que a CLI de migrações e a seed precisam (sem JWT_SECRET). */
export const databaseEnvSchema = envSchema.pick({
  DATABASE_URL: true,
  DB_HOST: true,
  DB_PORT: true,
  DB_USER: true,
  DB_PASSWORD: true,
  DB_NAME: true,
  DB_SSL: true,
  DB_LOGGING: true,
});
export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;

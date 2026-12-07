import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from './applications/applications.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import {
  databaseEnvSchema,
  envSchema,
  type DatabaseEnv,
  type Env,
} from './config/env';
import { databaseOptions } from './database/database.options';
import { HealthModule } from './health/health.module';
import { OpportunitiesModule } from './opportunities/opportunities.module';
import { RateLimitModule } from './rate-limit.module';
import { StatsModule } from './stats/stats.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        ...databaseOptions(pickDatabaseEnv(config)),
        // Aplica as migrações pendentes no arranque. Com várias instâncias a arrancar ao
        // mesmo tempo, correr antes `npm run migration:run` como passo do deploy.
        migrationsRun: true,
      }),
    }),

    // Primeiro a autenticação (o guard que define o utilizador), depois a autorização
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          ttl: config.get('JWT_ACCESS_TTL', { infer: true }),
          issuer: 'kamba-connect-api',
          audience: 'kamba-connect',
        },
        refreshToken: { ttl: config.get('JWT_REFRESH_TTL', { infer: true }) },
      }),
    }),
    // Nega por omissão: cada rota declara @Public(), @Can(...) ou @Can.Anyone()
    AuthorizationModule.forRoot(),
    RateLimitModule,

    HealthModule,
    AuthModule,
    CatalogModule,
    OpportunitiesModule,
    ApplicationsModule,
    StatsModule,
  ],
})
export class AppModule {}

function pickDatabaseEnv(config: ConfigService<Env, true>): DatabaseEnv {
  const keys = Object.keys(databaseEnvSchema.shape) as (keyof DatabaseEnv)[];
  return Object.fromEntries(
    keys.map((key) => [key, config.get(key, { infer: true })]),
  ) as DatabaseEnv;
}

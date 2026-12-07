import type { DataSourceOptions } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import {
  RefreshTokenEntity,
  RevokedTokenFamilyEntity,
} from '../auth/refresh-token.entity';
import { CategoryEntity } from '../catalog/category.entity';
import { APP_TIME_ZONE } from '../common/dates';
import type { DatabaseEnv } from '../config/env';
import { OpportunityEntity } from '../opportunities/opportunity.entity';
import { OrganizationEntity } from '../organizations/organization.entity';
import { UserEntity } from '../users/user.entity';
import { MIGRATIONS } from './migrations';
import { QueryLogger } from './query-logger';

export const ENTITIES = [
  UserEntity,
  OrganizationEntity,
  CategoryEntity,
  OpportunityEntity,
  ApplicationEntity,
  RefreshTokenEntity,
  RevokedTokenFamilyEntity,
];

/**
 * Opções comuns à app (TypeOrmModule), à CLI de migrações e à seed. Entidades e migrações
 * vão por referência, não por glob: funciona igual a partir de `dist/`, do ts-node e do Jest.
 * `synchronize` fica desligado: o esquema só muda por migrações.
 */
export function databaseOptions(env: DatabaseEnv) {
  const connection = env.DATABASE_URL
    ? { url: env.DATABASE_URL }
    : {
        host: env.DB_HOST,
        port: env.DB_PORT,
        username: env.DB_USER,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
      };

  return {
    type: 'postgres',
    ...connection,
    ssl: env.DB_SSL ? { rejectUnauthorized: true } : false,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    synchronize: false,
    // gen_random_uuid() faz parte do PostgreSQL 13+; as extensões são criadas pelas migrações
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    // COUNT() e SUM() devolvem bigint: como número, não como texto
    parseInt8: true,
    // Sem DB_LOGGING, nada: as violações esperadas (email repetido, candidatura repetida) viram
    // 409 e não são erros; um erro inesperado chega ao filtro de erros, que o regista.
    // Com DB_LOGGING, o SQL sem os parâmetros (que trazem hashes): ver QueryLogger.
    // (Um logger próprio recebe todas as chamadas: só existe com DB_LOGGING.)
    ...(env.DB_LOGGING
      ? { logging: true as const, logger: new QueryLogger() }
      : { logging: false as const }),
    applicationName: 'kamba-connect-api',
    // CURRENT_DATE no fuso de Angola, como today() em common/dates.ts
    extra: { options: `-c timezone=${APP_TIME_ZONE}` },
  } satisfies DataSourceOptions;
}

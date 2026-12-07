import type { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { DataSource } from 'typeorm';
import { TypeOrmRefreshTokenStore } from '../src/auth/typeorm-refresh-token.store';
import { databaseOptions } from '../src/database/database.options';
import { databaseEnvSchema } from '../src/config/env';
import { createTestDatabase } from './support/test-database';

// O contrato oficial do pacote de autenticação, contra o PostgreSQL a sério e com os casos
// concorrentes (o mesmo refresh token gasto em paralelo: só um pedido pode ganhar).
describe('TypeOrmRefreshTokenStore (contrato)', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let dataSource: DataSource;
  let store: TypeOrmRefreshTokenStore;

  beforeAll(async () => {
    database = await createTestDatabase();
    dataSource = new DataSource(
      databaseOptions(databaseEnvSchema.parse({ DATABASE_URL: database.url })),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    const storage = {
      registerSource: () => undefined,
    } as unknown as AuthenticationStorage;
    store = new TypeOrmRefreshTokenStore(dataSource, storage);
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await database?.drop();
  });

  const cases = authenticationStoreContract(() => ({ refreshTokens: store }), {
    contracts: ['refreshTokens'],
    concurrent: true,
  });

  for (const testCase of cases) {
    it(testCase.name, () => testCase.run());
  }
});

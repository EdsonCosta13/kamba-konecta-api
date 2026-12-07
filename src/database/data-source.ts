import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { databaseEnvSchema } from '../config/env';
import { databaseOptions } from './database.options';

// DataSource da CLI do TypeORM (npm run migration:run | migration:revert | migration:generate)
// e da seed. Lê o mesmo .env que a app, se existir; só precisa das variáveis da base de dados.
if (existsSync('.env')) process.loadEnvFile('.env');

export default new DataSource(
  databaseOptions(databaseEnvSchema.parse(process.env)),
);

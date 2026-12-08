import { randomBytes } from 'node:crypto';
import { Client } from 'pg';

/** Um id gerado pela base de dados: gen_random_uuid() dá UUID v4, em minúsculas. */
export const GENERATED_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Uma base de dados nova por ficheiro de teste, criada no servidor de TEST_DATABASE_URL e
 * apagada no fim: os testes nunca tocam em dados existentes. A conta precisa de CREATEDB.
 *
 *   TEST_DATABASE_URL=postgres://postgres:senha@localhost:5432/postgres npm run test:e2e
 */
export async function createTestDatabase(): Promise<{
  url: string;
  drop: () => Promise<void>;
}> {
  const adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) {
    throw new Error(
      'Define TEST_DATABASE_URL (um servidor PostgreSQL onde a conta pode criar bases de dados) para correr estes testes',
    );
  }
  const name = `kamba_test_${randomBytes(4).toString('hex')}`;
  await withAdmin(adminUrl, (client) =>
    client.query(`CREATE DATABASE ${name}`),
  );

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: () =>
      withAdmin(adminUrl, (client) =>
        client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
      ),
  };
}

async function withAdmin(
  url: string,
  run: (client: Client) => Promise<unknown>,
) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}

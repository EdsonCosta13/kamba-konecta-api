import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { configureApp, setupSwagger } from '../../src/app.setup';
import { today } from '../../src/common/dates';
import { createTestDatabase } from './test-database';

export type Role = 'voluntario' | 'organizacao';

export interface Account {
  id: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
  organizationId: string | null;
}

export const PASSWORD = 'uma-senha-forte';

/** AAAA-MM-DD daqui a `days` dias (negativo: no passado), contados a partir de hoje em Angola. */
export function inDays(days: number): string {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/**
 * A API inteira, como em main.ts, contra uma base de dados PostgreSQL nova (migrações reais),
 * criada para este ficheiro de testes e apagada no fim.
 * `throttle: false` (por omissão) desliga o limite de pedidos; o teste do limite liga-o.
 */
export async function createTestApp({ throttle = false } = {}) {
  const database = await createTestDatabase();
  process.env.DATABASE_URL = database.url;
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  // Depois do ambiente: as opções dos módulos lêem-no quando o AppModule é importado
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppModule } =
    require('../../src/app.module') as typeof import('../../src/app.module');

  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 })); // o custo por omissão é ~0,3 s por hash
  if (!throttle) {
    builder = builder
      .overrideProvider(ThrottlerGuard)
      .useValue({ canActivate: () => true });
  }
  const moduleRef = await builder.compile();
  const app: INestApplication<App> = moduleRef.createNestApplication({
    logger: false,
  });
  configureApp(app); // o mesmo prefixo, validação, erros e CORS que main.ts
  setupSwagger(app); // e a documentação em /api/docs (antes de init: depois, as rotas dão 404)
  await app.init();

  const dataSource = app.get(DataSource);
  const api = () => request(app.getHttpServer());

  /** Regista uma conta pela rota real e devolve a sessão. */
  async function signUp(
    role: Role,
    name = role === 'organizacao'
      ? 'Organização de Teste'
      : 'Voluntária de Teste',
  ): Promise<Account> {
    const email = `${role}-${randomBytes(5).toString('hex')}@example.com`;
    const { body } = await api()
      .post('/api/auth/register')
      .send({ name, email, password: PASSWORD, role, acceptTerms: true })
      .expect(201);
    return {
      id: body.user.id,
      email,
      password: PASSWORD,
      token: body.accessToken,
      refreshToken: body.refreshToken,
      organizationId: body.user.organization?.id ?? null,
    };
  }

  /** Uma organização publica uma oportunidade, por omissão pontual e daqui a um mês. */
  async function publish(
    org: Account,
    fields: Record<string, unknown> = {},
  ): Promise<{ id: string; [key: string]: unknown }> {
    const { body } = await api()
      .post('/api/opportunities')
      .set(bearer(org.token))
      .send({
        title: 'Pintura da escola primária do Rangel',
        summary: 'Um sábado a pintar salas de aula com a comunidade.',
        description:
          'Tintas e pincéis fornecidos; precisamos de mãos para pintar quatro salas e o muro.',
        category: 'comunidade',
        province: 'Luanda',
        municipality: 'Rangel',
        date: inDays(30),
        schedule: '08:00 – 13:00',
        commitment: 'pontual',
        spots: 5,
        ...fields,
      })
      .expect(201);
    return body;
  }

  /** Candidata-se e devolve a candidatura (201). */
  async function apply(volunteer: Account, opportunityId: string) {
    const { body } = await api()
      .post('/api/applications')
      .set(bearer(volunteer.token))
      .send({ opportunityId })
      .expect(201);
    return body as { id: string; status: string };
  }

  /** Muda a data directamente na base de dados: a API não deixa pôr datas no passado. */
  async function setDate(opportunityId: string, date: string) {
    await dataSource.query('UPDATE opportunities SET date = $1 WHERE id = $2', [
      date,
      opportunityId,
    ]);
  }

  async function spotsTaken(opportunityId: string): Promise<number> {
    const { body } = await api()
      .get(`/api/opportunities/${opportunityId}`)
      .expect(200);
    return body.spotsTaken;
  }

  return {
    app,
    api,
    dataSource,
    signUp,
    publish,
    apply,
    setDate,
    spotsTaken,
    async close() {
      await app.close();
      await database.drop();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

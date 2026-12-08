import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { z } from 'zod';
import {
  myApplicationSchema,
  receivedApplicationSchema,
} from '../src/applications/application.response';
import { sessionSchema, sessionTokensSchema } from '../src/auth/auth.response';
import {
  categorySchema,
  provincesSchema,
} from '../src/catalog/catalog.response';
import { apiErrorSchema, zodOpenApiConverter } from '../src/common/openapi';
import { OPPORTUNITY_ID_EXAMPLE } from '../src/common/schemas';
import { livenessSchema } from '../src/health/health.controller';
import {
  facetsSchema,
  managedOpportunitySchema,
  opportunitySchema,
} from '../src/opportunities/opportunity.response';
import {
  dashboardStatsSchema,
  platformStatsSchema,
} from '../src/stats/stats.response';
import { userResponseSchema } from '../src/users/user.types';
import {
  bearer,
  createTestApp,
  inDays,
  PASSWORD,
  type Account,
  type TestApp,
} from './support/app';

type Method = 'get' | 'post' | 'patch' | 'delete';

interface MediaType {
  schema?: unknown;
  examples?: Record<string, { value: unknown }>;
}

// A documentação em /api/docs: que está completa, e que cada resposta real é a documentada.
// As respostas são verificadas com os esquemas Zod de onde a documentação sai (strictObject:
// um campo a mais, como o hash da palavra-passe, falha).
describe('Documentação OpenAPI (e2e)', () => {
  let t: TestApp;
  let doc: OpenAPIObject;

  beforeAll(async () => {
    t = await createTestApp();
    doc = (await t.api().get('/api/docs-json').expect(200)).body;
  });

  afterAll(async () => {
    await t?.close();
  });

  const operations = () =>
    Object.entries(doc.paths).flatMap(([path, item]) =>
      (['get', 'post', 'patch', 'delete'] as const)
        .filter((method) => item[method])
        .map((method) => ({ path, method, operation: item[method]! })),
    );

  /** O esquema que a documentação deve ter para este esquema Zod. */
  function openApiSchemaOf(schema: z.ZodType): unknown {
    const converted = zodOpenApiConverter(schema, { schemaType: 'output' });
    return JSON.parse(
      JSON.stringify(converted!.schema).replaceAll(
        '#/definitions/',
        '#/components/schemas/',
      ),
    );
  }

  /**
   * A resposta real está documentada nesta rota, com este código e este esquema, e segue-o.
   * `example`: o corpo é igual a um dos exemplos documentados para esse código.
   */
  function expectDocumented(
    res: Response,
    method: Method,
    path: string,
    schema?: z.ZodType,
    { example = false } = {},
  ) {
    const route = `${method.toUpperCase()} ${path}`;
    const operation = doc.paths[path]?.[method];
    if (!operation) throw new Error(`${route} não está documentada`);
    const response = operation.responses[String(res.status)] as
      { content?: Record<string, MediaType> } | undefined;
    if (!response)
      throw new Error(
        `${route}: a resposta ${res.status} não está documentada`,
      );

    if (!schema) {
      expect(response.content).toBeUndefined();
      return;
    }
    const media = response.content?.['application/json'];
    expect(media?.schema).toEqual(openApiSchemaOf(schema));
    schema.parse(res.body);
    if (example) {
      const examples = Object.values(media?.examples ?? {}).map((e) => e.value);
      expect(examples).toContainEqual(res.body);
    }
  }

  const error = (res: Response, method: Method, path: string, example = true) =>
    expectDocumented(res, method, path, apiErrorSchema, { example });

  describe('o documento', () => {
    it('serve o Swagger UI em /api/docs e o JSON em /api/docs-json', async () => {
      const res = await t.api().get('/api/docs').expect(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
      expect(doc.openapi).toMatch(/^3\.0/);
      expect(doc.info.title).toBe('Kamba Konecta API');
    });

    it('cada rota tem resumo, tag e o esquema da resposta de sucesso', () => {
      // 24 em /api, mais /health e /ready
      expect(operations().length).toBeGreaterThanOrEqual(26);
      for (const { path, method, operation } of operations()) {
        const route = `${method.toUpperCase()} ${path}`;
        expect([route, operation.summary]).toEqual([route, expect.any(String)]);
        expect([route, operation.tags?.length]).toEqual([route, 1]);
        const success = Object.entries(operation.responses).filter(([code]) =>
          code.startsWith('2'),
        );
        expect([route, success.length]).toEqual([route, 1]);
        const [code, response] = success[0]! as [string, MediaType & object];
        const content = (response as { content?: Record<string, MediaType> })
          .content;
        if (code === '204')
          expect([route, content]).toEqual([route, undefined]);
        else
          expect([route, content?.['application/json']?.schema]).toEqual([
            route,
            expect.any(Object),
          ]);
      }
    });

    it('as rotas com sessão têm o cadeado e o 401; as da API têm o 429; as sondas, nenhum', () => {
      for (const { path, method, operation } of operations()) {
        const route = `${method.toUpperCase()} ${path}`;
        const codes = Object.keys(operation.responses);
        const secured = (operation.security ?? []).length > 0;
        if (secured)
          expect([route, codes.includes('401')]).toEqual([route, true]);
        const probe = path === '/health' || path === '/ready';
        expect([route, codes.includes('429')]).toEqual([route, !probe]);
      }
    });

    it('os esquemas têm nome e não trazem o ruído do conversor', () => {
      expect(Object.keys(doc.components?.schemas ?? {})).toEqual(
        expect.arrayContaining([
          'ApiError',
          'Session',
          'SessionTokens',
          'User',
          'Organization',
          'Category',
          'Opportunity',
          'ManagedOpportunity',
          'OpportunityFacets',
          'MyApplication',
          'ReceivedApplication',
          'PlatformStats',
          'DashboardStats',
          'VolunteerStats',
          'OrganizationStats',
          'CreateOpportunityRequest',
        ]),
      );
      const json = JSON.stringify(doc);
      expect(json).not.toContain(String(Number.MAX_SAFE_INTEGER));
      expect(json).not.toContain('#/definitions/');
    });

    it('as queries e os ids no caminho estão descritos', () => {
      const list = doc.paths['/api/opportunities']!.get!;
      const parameters = list.parameters as {
        name: string;
        description?: string;
      }[];
      expect(parameters.map((p) => p.name)).toEqual([
        'q',
        'category',
        'province',
        'month',
        'commitment',
        'organization',
        'upcoming',
        'available',
        'limit',
        'offset',
      ]);
      for (const p of parameters)
        expect([p.name, p.description]).toEqual([p.name, expect.any(String)]);

      const findOne = doc.paths['/api/opportunities/{id}']!.get!;
      expect(findOne.parameters).toEqual([
        expect.objectContaining({
          name: 'id',
          in: 'path',
          description: expect.any(String),
          schema: expect.objectContaining({
            format: 'uuid',
            example: OPPORTUNITY_ID_EXAMPLE,
          }),
        }),
      ]);
    });
  });

  describe('as respostas reais são as documentadas', () => {
    let org: Account;
    let otherOrg: Account;
    let volunteer: Account;

    const as = (account: Account) => bearer(account.token);

    beforeAll(async () => {
      [org, otherOrg, volunteer] = await Promise.all([
        t.signUp('organizacao', 'Mar Limpo Angola'),
        t.signUp('organizacao', 'Verde Maiombe'),
        t.signUp('voluntario'),
      ]);
    });

    it('sondas, catálogo e números públicos', async () => {
      expectDocumented(
        await t.api().get('/health'),
        'get',
        '/health',
        livenessSchema,
      );
      for (const [path, schema] of [
        ['/api/categories', z.array(categorySchema)],
        ['/api/provinces', provincesSchema],
        ['/api/stats', platformStatsSchema],
        ['/api/facets', facetsSchema],
      ] as const)
        expectDocumented(await t.api().get(path), 'get', path, schema);
    });

    it('contas e sessão', async () => {
      const email = `nova-${Date.now()}@example.com`;
      const register = (body: object) =>
        t.api().post('/api/auth/register').send(body);

      const created = await register({
        name: 'Ana Domingos',
        email,
        password: PASSWORD,
        role: 'voluntario',
        acceptTerms: true,
      });
      expectDocumented(created, 'post', '/api/auth/register', sessionSchema);
      error(
        await register({
          name: 'Ana Domingos',
          email,
          password: PASSWORD,
          role: 'voluntario',
          acceptTerms: true,
        }),
        'post',
        '/api/auth/register',
      );
      error(
        await register({
          name: 'Ana Domingos',
          email: 'nao-e-email',
          password: '123',
          role: 'voluntario',
          acceptTerms: false,
        }),
        'post',
        '/api/auth/register',
      );
      error(
        await t
          .api()
          .post('/api/auth/register')
          .set('content-type', 'application/json')
          .send('{nao é json'),
        'post',
        '/api/auth/register',
      );

      const login = (password: string) =>
        t.api().post('/api/auth/login').send({ email, password });
      expectDocumented(
        await login(PASSWORD),
        'post',
        '/api/auth/login',
        sessionSchema,
      );
      error(await login('errada'), 'post', '/api/auth/login');

      const { refreshToken } = created.body as { refreshToken: string };
      const refresh = () =>
        t.api().post('/api/auth/refresh').send({ refreshToken });
      expectDocumented(
        await refresh(),
        'post',
        '/api/auth/refresh',
        sessionTokensSchema,
      );
      error(await refresh(), 'post', '/api/auth/refresh'); // reutilizado
      error(
        await t.api().post('/api/auth/refresh').send({}),
        'post',
        '/api/auth/refresh',
      );

      expectDocumented(
        await t.api().get('/api/auth/me').set(as(org)),
        'get',
        '/api/auth/me',
        userResponseSchema,
      );
      expectDocumented(
        await t.api().get('/api/auth/me').set(as(volunteer)),
        'get',
        '/api/auth/me',
        userResponseSchema,
      );
      error(await t.api().get('/api/auth/me'), 'get', '/api/auth/me');
      error(
        await t.api().get('/api/auth/me').set(bearer('token-inventado')),
        'get',
        '/api/auth/me',
      );

      const session = await login(PASSWORD);
      expectDocumented(
        await t
          .api()
          .post('/api/auth/logout')
          .send({ refreshToken: session.body.refreshToken }),
        'post',
        '/api/auth/logout',
      );
    });

    it('oportunidades', async () => {
      const opportunity = await t.publish(org, { spots: 2 });
      const path = '/api/opportunities/{id}';

      // Publicar
      expectDocumented(
        await t
          .api()
          .post('/api/opportunities')
          .set(as(org))
          .send({
            title: 'Limpeza do mangal do Mussulo',
            summary: 'Recolha de plástico no mangal.',
            description: 'Uma manhã de limpeza no mangal do Mussulo.',
            category: 'ambiente',
            province: 'Luanda',
            municipality: 'Belas',
            date: inDays(10),
            schedule: '08:00 – 12:00',
            commitment: 'recorrente',
            spots: 25,
          }),
        'post',
        '/api/opportunities',
        opportunitySchema,
      );
      error(
        await t
          .api()
          .post('/api/opportunities')
          .set(as(org))
          .send({
            summary: 'Recolha de plástico no mangal.',
            description: 'Uma manhã de limpeza no mangal do Mussulo.',
            category: 'ambiente',
            province: 'Luanda',
            municipality: 'Belas',
            date: inDays(-1),
            schedule: '08:00 – 12:00',
            commitment: 'pontual',
            spots: 0,
          }),
        'post',
        '/api/opportunities',
      );
      error(
        await t.api().post('/api/opportunities').set(as(volunteer)).send({}),
        'post',
        '/api/opportunities',
      );

      // Ler
      expectDocumented(
        await t.api().get('/api/opportunities'),
        'get',
        '/api/opportunities',
        z.array(opportunitySchema),
      );
      error(
        await t.api().get('/api/opportunities?month=2026-13&limit=500'),
        'get',
        '/api/opportunities',
      );
      expectDocumented(
        await t.api().get(`/api/opportunities/${opportunity.id}`),
        'get',
        path,
        opportunitySchema,
      );
      error(await t.api().get('/api/opportunities/nao-existe'), 'get', path);
      expectDocumented(
        await t.api().get('/api/me/opportunities').set(as(org)),
        'get',
        '/api/me/opportunities',
        z.array(managedOpportunitySchema),
      );
      error(
        await t.api().get('/api/me/opportunities').set(as(volunteer)),
        'get',
        '/api/me/opportunities',
      );
      expectDocumented(
        await t.api().get('/api/me/recommendations').set(as(volunteer)),
        'get',
        '/api/me/recommendations',
        z.array(opportunitySchema),
      );
      error(
        await t
          .api()
          .get('/api/me/recommendations?limit=21')
          .set(as(volunteer)),
        'get',
        '/api/me/recommendations',
      );

      // Editar
      const patch = (account: Account, body: object) =>
        t
          .api()
          .patch(`/api/opportunities/${opportunity.id}`)
          .set(as(account))
          .send(body);
      expectDocumented(
        await patch(org, { spots: 3 }),
        'patch',
        path,
        opportunitySchema,
      );
      error(await patch(org, {}), 'patch', path);
      error(await patch(otherOrg, { spots: 4 }), 'patch', path);
      await t.apply(volunteer, opportunity.id);
      await t.apply(await t.signUp('voluntario'), opportunity.id);
      // A mensagem diz o número de vagas ocupadas: só o esquema é o do exemplo
      error(await patch(org, { spots: 1 }), 'patch', path, false);

      // Apagar
      const remove = (id: string, account = org) =>
        t.api().delete(`/api/opportunities/${id}`).set(as(account));
      error(await remove(opportunity.id), 'delete', path);
      error(await remove(opportunity.id, otherOrg), 'delete', path);
      const empty = await t.publish(org);
      expectDocumented(await remove(empty.id), 'delete', path);
    });

    it('candidaturas', async () => {
      const opportunity = await t.publish(org, { spots: 1 });
      const apply = (account: Account, body: object) =>
        t.api().post('/api/applications').set(as(account)).send(body);

      // Candidatar-se
      const created = await apply(volunteer, { opportunityId: opportunity.id });
      expectDocumented(
        created,
        'post',
        '/api/applications',
        myApplicationSchema,
      );
      const applicationId = (created.body as { id: string }).id;
      error(
        await apply(volunteer, { opportunityId: opportunity.id }),
        'post',
        '/api/applications',
      );
      const late = await t.signUp('voluntario');
      error(
        await apply(late, { opportunityId: opportunity.id }),
        'post',
        '/api/applications',
      ); // Vagas esgotadas
      const past = await t.publish(org);
      await t.setDate(past.id, inDays(-2));
      error(
        await apply(late, { opportunityId: past.id }),
        'post',
        '/api/applications',
      );
      error(
        await apply(late, { opportunityId: randomUUID() }),
        'post',
        '/api/applications',
      );
      error(
        await apply(late, {
          opportunityId: past.id,
          message: 'x'.repeat(501),
        }),
        'post',
        '/api/applications',
        false,
      );
      error(
        await apply(org, { opportunityId: opportunity.id }),
        'post',
        '/api/applications',
      );

      expectDocumented(
        await t
          .api()
          .get('/api/me/applications?status=pendente,confirmada&upcoming=true')
          .set(as(volunteer)),
        'get',
        '/api/me/applications',
        z.array(myApplicationSchema),
      );
      error(
        await t.api().get('/api/me/applications?status=x').set(as(volunteer)),
        'get',
        '/api/me/applications',
        false,
      );

      // A organização
      const review = (action: string, account = org, body: object = {}) =>
        t
          .api()
          .post(`/api/applications/${applicationId}/${action}`)
          .set(as(account))
          .send(body);
      expectDocumented(
        await t
          .api()
          .get(`/api/opportunities/${opportunity.id}/applications`)
          .set(as(org)),
        'get',
        '/api/opportunities/{id}/applications',
        z.array(receivedApplicationSchema),
      );
      error(
        await t
          .api()
          .get(`/api/opportunities/${opportunity.id}/applications`)
          .set(as(otherOrg)),
        'get',
        '/api/opportunities/{id}/applications',
      );
      error(
        await review('complete', org, { hours: 3 }),
        'post',
        '/api/applications/{id}/complete',
      ); // ainda pendente
      expectDocumented(
        await review('confirm'),
        'post',
        '/api/applications/{id}/confirm',
        receivedApplicationSchema,
      );
      error(
        await review('confirm', otherOrg),
        'post',
        '/api/applications/{id}/confirm',
      );
      error(
        await review('complete', org, { hours: 3 }),
        'post',
        '/api/applications/{id}/complete',
      ); // ainda não chegou o dia
      error(
        await review('complete', org, { hours: 0 }),
        'post',
        '/api/applications/{id}/complete',
      );
      await t.setDate(opportunity.id, inDays(0));
      expectDocumented(
        await review('complete', org, { hours: 3 }),
        'post',
        '/api/applications/{id}/complete',
        receivedApplicationSchema,
      );
      error(await review('reject'), 'post', '/api/applications/{id}/reject');
      error(
        await t
          .api()
          .post(`/api/applications/${applicationId}/cancel`)
          .set(as(volunteer)),
        'post',
        '/api/applications/{id}/cancel',
      );

      // Cancelar e recusar
      const open = await t.publish(org);
      const second = await t.apply(late, open.id);
      expectDocumented(
        await t
          .api()
          .post(`/api/applications/${second.id}/cancel`)
          .set(as(late)),
        'post',
        '/api/applications/{id}/cancel',
        myApplicationSchema,
      );
      const third = await t.apply(volunteer, open.id);
      expectDocumented(
        await t.api().post(`/api/applications/${third.id}/reject`).set(as(org)),
        'post',
        '/api/applications/{id}/reject',
        receivedApplicationSchema,
      );
      error(
        await t
          .api()
          .post('/api/applications/00000000-0000-4000-8000-000000000000/cancel')
          .set(as(volunteer)),
        'post',
        '/api/applications/{id}/cancel',
      );
    });

    it('números do painel', async () => {
      for (const account of [volunteer, org])
        expectDocumented(
          await t.api().get('/api/me/stats').set(as(account)),
          'get',
          '/api/me/stats',
          dashboardStatsSchema,
        );
    });
  });
});

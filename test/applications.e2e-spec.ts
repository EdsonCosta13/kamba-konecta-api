import { randomUUID } from 'node:crypto';
import {
  bearer,
  createTestApp,
  inDays,
  type Account,
  type TestApp,
} from './support/app';

// Vagas, candidaturas e números: RN-30 a RN-43, RN-55 a RN-57; CA-05 a CA-10, CA-12 e CA-15.
describe('Candidaturas (e2e)', () => {
  let t: TestApp;
  let org: Account;
  let otherOrg: Account;

  beforeAll(async () => {
    t = await createTestApp();
    [org, otherOrg] = await Promise.all([
      t.signUp('organizacao', 'Saúde Para Todos'),
      t.signUp('organizacao', 'Verde Maiombe'),
    ]);
  });

  afterAll(async () => {
    await t?.close();
  });

  const post = (path: string, account: Account, body: object = {}) =>
    t.api().post(path).set(bearer(account.token)).send(body);
  const volunteers = (n: number) =>
    Promise.all(Array.from({ length: n }, () => t.signUp('voluntario')));

  describe('candidatar-se', () => {
    it('RN-38: uma candidatura nova fica pendente e ocupa uma vaga (RN-31)', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      const { body } = await post('/api/applications', volunteer!, {
        opportunityId: opportunity.id,
        message: '  Tenho experiência com crianças. ',
      }).expect(201);
      expect(body).toEqual({
        id: expect.any(String),
        status: 'pendente',
        message: 'Tenho experiência com crianças.',
        hours: null,
        createdAt: expect.stringMatching(/Z$/),
        updatedAt: expect.stringMatching(/Z$/),
        opportunity: expect.objectContaining({
          id: opportunity.id,
          spotsTaken: 1,
        }),
      });
      expect(await t.spotsTaken(opportunity.id)).toBe(1);
    });

    it('CA-05: com 1 vaga e dois pedidos ao mesmo tempo, um 201 e um 409 "Vagas esgotadas"', async () => {
      const opportunity = await t.publish(org, { spots: 1 });
      const [first, second] = await volunteers(2);
      const results = await Promise.all(
        [first!, second!].map((v) =>
          post('/api/applications', v, { opportunityId: opportunity.id }),
        ),
      );
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(results.find((r) => r.status === 409)!.body.message).toBe(
        'Vagas esgotadas',
      );
      expect(await t.spotsTaken(opportunity.id)).toBe(1);
    });

    it('RN-32: 8 pedidos ao mesmo tempo por 3 vagas, exactamente 3 entram', async () => {
      const opportunity = await t.publish(org, { spots: 3 });
      const crowd = await volunteers(8);
      const results = await Promise.all(
        crowd.map((v) =>
          post('/api/applications', v, { opportunityId: opportunity.id }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect(results.filter((r) => r.status === 409)).toHaveLength(5);
      expect(await t.spotsTaken(opportunity.id)).toBe(3);
      const [{ count }] = await t.dataSource.query(
        'SELECT count(*) FROM applications WHERE opportunity_id = $1',
        [opportunity.id],
      );
      expect(count).toBe(3);
    });

    it('CA-06: candidatar-se outra vez, com a candidatura pendente, dá 409', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      await t.apply(volunteer!, opportunity.id);
      const again = await post('/api/applications', volunteer!, {
        opportunityId: opportunity.id,
      }).expect(409);
      expect(again.body.message).toBe('Já te candidataste a esta oportunidade');
      expect(await t.spotsTaken(opportunity.id)).toBe(1);

      // Também com as vagas esgotadas: o motivo é o mesmo
      const single = await t.publish(org, { spots: 1 });
      await t.apply(volunteer!, single.id);
      const full = await post('/api/applications', volunteer!, {
        opportunityId: single.id,
      }).expect(409);
      expect(full.body.message).toBe('Já te candidataste a esta oportunidade');
    });

    it('CA-09: uma oportunidade pontual que já passou dá 409 "Esta oportunidade já decorreu"', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      await t.setDate(opportunity.id, inDays(-1));
      const res = await post('/api/applications', volunteer!, {
        opportunityId: opportunity.id,
      }).expect(409);
      expect(res.body.message).toBe('Esta oportunidade já decorreu');
      expect(await t.spotsTaken(opportunity.id)).toBe(0);

      // Uma recorrente que começou no passado continua aberta (RN-24)
      const recurring = await t.publish(org, { commitment: 'recorrente' });
      await t.setDate(recurring.id, inDays(-30));
      await t.apply(volunteer!, recurring.id);
      // E uma pontual de hoje também (RN-60)
      const todayOne = await t.publish(org, { date: inDays(0) });
      await t.apply(volunteer!, todayOne.id);
    });

    it('uma oportunidade que não existe dá 404; um corpo inválido, 400', async () => {
      const [volunteer] = await volunteers(1);
      await post('/api/applications', volunteer!, {
        opportunityId: randomUUID(),
      }).expect(404);
      const malformed = await post('/api/applications', volunteer!, {
        opportunityId: 'limpeza-ilha-de-luanda',
      }).expect(400);
      expect(malformed.body.message).toEqual([
        'opportunityId: Id de oportunidade inválido',
      ]);
      const bad = await post('/api/applications', volunteer!, {
        message: 'x'.repeat(501),
      }).expect(400);
      expect(
        bad.body.message.map((m: string) => m.split(':')[0]).sort(),
      ).toEqual(['message', 'opportunityId']);
    });

    it('CA-10: uma conta de organização não se candidata (403)', async () => {
      const opportunity = await t.publish(otherOrg);
      await post('/api/applications', org, {
        opportunityId: opportunity.id,
      }).expect(403);
      await t
        .api()
        .post('/api/applications')
        .send({ opportunityId: opportunity.id })
        .expect(401);
      await t
        .api()
        .get('/api/me/applications')
        .set(bearer(org.token))
        .expect(403);
    });
  });

  describe('cancelar', () => {
    it('CA-07: cancelar liberta a vaga e permite candidatar-se de novo', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org, { spots: 1 });
      const application = await t.apply(volunteer!, opportunity.id);

      const { body } = await post(
        `/api/applications/${application.id}/cancel`,
        volunteer!,
      ).expect(200);
      expect(body).toMatchObject({ id: application.id, status: 'cancelada' });
      expect(await t.spotsTaken(opportunity.id)).toBe(0);

      const again = await t.apply(volunteer!, opportunity.id);
      expect(again.id).not.toBe(application.id);
      expect(await t.spotsTaken(opportunity.id)).toBe(1);
    });

    it('CA-08: cancelar uma candidatura já cancelada dá 409 com o motivo', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);
      await post(
        `/api/applications/${application.id}/cancel`,
        volunteer!,
      ).expect(200);
      const again = await post(
        `/api/applications/${application.id}/cancel`,
        volunteer!,
      ).expect(409);
      expect(again.body).toEqual({
        statusCode: 409,
        message: 'Não é possível cancelar: a candidatura está cancelada',
        error: 'Conflict',
      });
      expect(await t.spotsTaken(opportunity.id)).toBe(0);
    });

    it('RN-42: dois cancelamentos ao mesmo tempo libertam uma só vaga', async () => {
      const [volunteer, other] = await volunteers(2);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);
      await t.apply(other!, opportunity.id);
      const results = await Promise.all([
        post(`/api/applications/${application.id}/cancel`, volunteer!),
        post(`/api/applications/${application.id}/cancel`, volunteer!),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(await t.spotsTaken(opportunity.id)).toBe(1);
    });

    it('a candidatura de outro voluntário é 404; um id mal formado também', async () => {
      const [volunteer, other] = await volunteers(2);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);
      await post(`/api/applications/${application.id}/cancel`, other!).expect(
        404,
      );
      await post('/api/applications/nao-e-um-uuid/cancel', other!).expect(404);
      await post(`/api/applications/${application.id}/cancel`, org).expect(403);
    });
  });

  describe('avaliar', () => {
    it('RN-40: confirmar uma pendente, recusar uma confirmada (liberta a vaga); recusada é final', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);

      const confirmed = await post(
        `/api/applications/${application.id}/confirm`,
        org,
      ).expect(200);
      expect(confirmed.body).toMatchObject({
        status: 'confirmada',
        volunteer: { id: volunteer!.id, email: volunteer!.email },
      });
      expect(await t.spotsTaken(opportunity.id)).toBe(1); // confirmar não mexe nas vagas

      const again = await post(
        `/api/applications/${application.id}/confirm`,
        org,
      ).expect(409);
      expect(again.body.message).toBe(
        'Não é possível confirmar: a candidatura está confirmada',
      );

      await post(`/api/applications/${application.id}/reject`, org).expect(200);
      expect(await t.spotsTaken(opportunity.id)).toBe(0);
      const cancel = await post(
        `/api/applications/${application.id}/cancel`,
        volunteer!,
      ).expect(409);
      expect(cancel.body.message).toBe(
        'Não é possível cancelar: a candidatura está recusada',
      );

      // RN-39: depois de recusado, não volta a candidatar-se à mesma oportunidade
      const reapply = await post('/api/applications', volunteer!, {
        opportunityId: opportunity.id,
      }).expect(409);
      expect(reapply.body.message).toBe(
        'Já te candidataste a esta oportunidade',
      );
    });

    it('RN-42: duas confirmações ao mesmo tempo, uma 200 e outra 409', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);
      const results = await Promise.all([
        post(`/api/applications/${application.id}/confirm`, org),
        post(`/api/applications/${application.id}/confirm`, org),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
    });

    it('CA-12: outra organização não vê, nem confirma, recusa ou conclui (404)', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      const application = await t.apply(volunteer!, opportunity.id);
      await t
        .api()
        .get(`/api/opportunities/${opportunity.id}/applications`)
        .set(bearer(otherOrg.token))
        .expect(404);
      for (const action of ['confirm', 'reject'])
        await post(
          `/api/applications/${application.id}/${action}`,
          otherOrg,
        ).expect(404);
      await post(`/api/applications/${application.id}/complete`, otherOrg, {
        hours: 3,
      }).expect(404);
      // Um voluntário não avalia
      await post(
        `/api/applications/${application.id}/confirm`,
        volunteer!,
      ).expect(403);
    });

    it('CA-15: concluir uma confirmada a uma acção pontual daqui a um mês dá 409', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org, { date: inDays(30) });
      const application = await t.apply(volunteer!, opportunity.id);
      await post(`/api/applications/${application.id}/confirm`, org).expect(
        200,
      );
      const res = await post(
        `/api/applications/${application.id}/complete`,
        org,
        {
          hours: 4,
        },
      ).expect(409);
      expect(res.body.message).toBe(
        'Só podes concluir a participação a partir do dia da actividade',
      );
    });

    it('RN-41: conclui a partir do dia da acção, ou a qualquer momento numa recorrente; as horas vão de 1 a 1000', async () => {
      const [volunteer] = await volunteers(1);
      const pontual = await t.publish(org, { date: inDays(0) });
      const recurring = await t.publish(org, {
        commitment: 'recorrente',
        date: inDays(60),
      });
      for (const opportunity of [pontual, recurring]) {
        const application = await t.apply(volunteer!, opportunity.id);
        // Só se conclui uma confirmada
        await post(`/api/applications/${application.id}/complete`, org, {
          hours: 3,
        }).expect(409);
        await post(`/api/applications/${application.id}/confirm`, org).expect(
          200,
        );
        for (const hours of [0, 1001, 2.5])
          await post(`/api/applications/${application.id}/complete`, org, {
            hours,
          }).expect(400);
        const { body } = await post(
          `/api/applications/${application.id}/complete`,
          org,
          { hours: 5 },
        ).expect(200);
        expect(body).toMatchObject({ status: 'concluida', hours: 5 });
        expect(await t.spotsTaken(opportunity.id)).toBe(1); // concluir não mexe nas vagas
        await post(`/api/applications/${application.id}/reject`, org).expect(
          409,
        );
      }
    });

    it('RN-43: a organização vê o nome, o email e a mensagem de cada voluntário', async () => {
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(org);
      await post('/api/applications', volunteer!, {
        opportunityId: opportunity.id,
        message: 'Posso levar sacos extra.',
      }).expect(201);
      const { body } = await t
        .api()
        .get(`/api/opportunities/${opportunity.id}/applications`)
        .set(bearer(org.token))
        .expect(200);
      expect(body).toEqual([
        {
          id: expect.any(String),
          status: 'pendente',
          message: 'Posso levar sacos extra.',
          hours: null,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
          volunteer: {
            id: volunteer!.id,
            name: 'Voluntária de Teste',
            email: volunteer!.email,
          },
        },
      ]);
    });
  });

  describe('painel', () => {
    it('RN-56: o voluntário vê as horas (total e deste mês), as concluídas, as activas e as próximas actividades', async () => {
      const [volunteer] = await volunteers(1);
      const done = await t.publish(org, {
        date: inDays(0),
        title: 'Acção de hoje',
      });
      const soon = await t.publish(org, {
        date: inDays(5),
        title: 'Daqui a 5 dias',
      });
      const later = await t.publish(org, {
        date: inDays(20),
        title: 'Daqui a 20 dias',
      });
      const cancelled = await t.publish(org, {
        date: inDays(2),
        title: 'Cancelada',
      });

      const a = await t.apply(volunteer!, done.id);
      await post(`/api/applications/${a.id}/confirm`, org).expect(200);
      await post(`/api/applications/${a.id}/complete`, org, {
        hours: 6,
      }).expect(200);
      const b = await t.apply(volunteer!, later.id);
      await post(`/api/applications/${b.id}/confirm`, org).expect(200);
      await t.apply(volunteer!, soon.id);
      const c = await t.apply(volunteer!, cancelled.id);
      await post(`/api/applications/${c.id}/cancel`, volunteer!).expect(200);

      const stats = await t
        .api()
        .get('/api/me/stats')
        .set(bearer(volunteer!.token))
        .expect(200);
      expect(stats.body).toEqual({
        role: 'voluntario',
        hours: 6,
        hoursThisMonth: 6,
        completed: 1,
        active: 2,
      });

      const next = await t
        .api()
        .get('/api/me/applications?status=pendente,confirmada&upcoming=true')
        .set(bearer(volunteer!.token))
        .expect(200);
      expect(
        next.body.map((x: { status: string; opportunity: { id: string } }) => [
          x.opportunity.id,
          x.status,
        ]),
      ).toEqual([
        [soon.id, 'pendente'],
        [later.id, 'confirmada'],
      ]);

      const all = await t
        .api()
        .get('/api/me/applications')
        .set(bearer(volunteer!.token))
        .expect(200);
      expect(all.body).toHaveLength(4);
      await t
        .api()
        .get('/api/me/applications?status=xpto')
        .set(bearer(volunteer!.token))
        .expect(400);
    });

    it('RN-57: a organização vê as oportunidades publicadas, os voluntários distintos e as horas doadas', async () => {
      const myOrg = await t.signUp('organizacao', 'Letras de Esperança');
      const [v1, v2, v3] = await volunteers(3);
      const first = await t.publish(myOrg, { date: inDays(0) });
      const second = await t.publish(myOrg, { title: 'Segunda acção' });
      await t.publish(myOrg, { title: 'Terceira, sem ninguém' });

      const a1 = await t.apply(v1!, first.id);
      await post(`/api/applications/${a1.id}/confirm`, myOrg).expect(200);
      await post(`/api/applications/${a1.id}/complete`, myOrg, {
        hours: 4,
      }).expect(200);
      await t.apply(v1!, second.id); // a mesma pessoa conta uma vez
      await t.apply(v2!, second.id);
      const a3 = await t.apply(v3!, second.id);
      await post(`/api/applications/${a3.id}/reject`, myOrg).expect(200); // recusada não conta

      const { body } = await t
        .api()
        .get('/api/me/stats')
        .set(bearer(myOrg.token))
        .expect(200);
      expect(body).toEqual({
        role: 'organizacao',
        opportunities: 3,
        volunteers: 2,
        hours: 4,
      });
    });

    it('RN-55: os números públicos contam voluntários, organizações, horas e comunidades', async () => {
      const before = (await t.api().get('/api/stats').expect(200)).body;
      const newOrg = await t.signUp('organizacao', 'Nova Organização');
      const [volunteer] = await volunteers(1);
      const opportunity = await t.publish(newOrg, {
        province: 'Namibe',
        municipality: 'Tômbwa',
        date: inDays(0),
      });
      await t.publish(newOrg, {
        title: 'Mesma comunidade',
        province: 'Namibe',
        municipality: 'tômbwa',
      });
      const application = await t.apply(volunteer!, opportunity.id);
      await post(`/api/applications/${application.id}/confirm`, newOrg).expect(
        200,
      );
      await post(`/api/applications/${application.id}/complete`, newOrg, {
        hours: 7,
      }).expect(200);

      const after = (await t.api().get('/api/stats').expect(200)).body;
      expect(after).toEqual({
        volunteers: before.volunteers + 1,
        organizations: before.organizations + 1,
        hours: before.hours + 7,
        communities: before.communities + 1,
      });
    });
  });
});

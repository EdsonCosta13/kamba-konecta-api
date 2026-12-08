import { randomUUID } from 'node:crypto';
import {
  bearer,
  createTestApp,
  inDays,
  type Account,
  type TestApp,
} from './support/app';
import { GENERATED_UUID } from './support/test-database';

type Opportunity = { id: string; [key: string]: unknown };

// Oportunidades, pesquisa e descoberta: RN-20 a RN-26, RN-50 a RN-54, RN-57;
// CA-11 a CA-14 e CA-16 a CA-19.
describe('Oportunidades (e2e)', () => {
  let t: TestApp;
  let orgA: Account;
  let orgB: Account;
  let volunteer: Account;

  beforeAll(async () => {
    t = await createTestApp();
    [orgA, orgB, volunteer] = await Promise.all([
      t.signUp('organizacao', 'Mar Limpo Angola'),
      t.signUp('organizacao', 'Bola na Rede'),
      t.signUp('voluntario'),
    ]);
  });

  afterAll(async () => {
    await t?.close();
  });

  const list = (query: string) =>
    t.api().get(`/api/opportunities?${query}`).expect(200);
  const ids = (body: Opportunity[]) => body.map((o) => o.id);

  describe('publicar', () => {
    it('publica em nome da organização da conta, com um UUID como id (RN-20)', async () => {
      const created = await t.publish(orgA, {
        title: 'Explicações de Matemática no Cazenga',
        requirements: ['Ensino médio concluído'],
      });
      expect(created).toEqual({
        id: expect.stringMatching(GENERATED_UUID),
        title: 'Explicações de Matemática no Cazenga',
        summary: expect.any(String),
        description: expect.any(String),
        category: 'comunidade',
        organization: {
          id: orgA.organizationId,
          name: 'Mar Limpo Angola',
          initials: 'ML',
        },
        province: 'Luanda',
        municipality: 'Rangel',
        date: inDays(30),
        schedule: '08:00 – 13:00',
        commitment: 'pontual',
        spots: 5,
        spotsTaken: 0,
        requirements: ['Ensino médio concluído'],
      });
      await t
        .api()
        .get(`/api/opportunities/${created.id}`)
        .expect(200, created);
    });

    it('um título repetido tem outro id; o id não muda com o título', async () => {
      const title = 'Limpeza da praia '.repeat(8).trim(); // 135 caracteres
      const first = await t.publish(orgA, { title });
      const second = await t.publish(orgB, { title });
      expect(second.id).toMatch(GENERATED_UUID);
      expect(second.id).not.toBe(first.id);

      const renamed = await t
        .api()
        .patch(`/api/opportunities/${first.id}`)
        .set(bearer(orgA.token))
        .send({ title: 'Outro título completamente diferente' })
        .expect(200);
      expect(renamed.body.id).toBe(first.id);
      expect(renamed.body.title).toBe('Outro título completamente diferente');
    });

    it('CA-11: uma conta de voluntário não publica (403)', async () => {
      const res = await t
        .api()
        .post('/api/opportunities')
        .set(bearer(volunteer.token))
        .send({ title: 'Qualquer coisa' })
        .expect(403);
      expect(res.body).toEqual({
        statusCode: 403,
        message: 'A tua conta não tem permissão para fazer isto',
        error: 'Forbidden',
      });
      await t.api().post('/api/opportunities').send({}).expect(401);
    });

    it('CA-19: uma data anterior a hoje, ou que não existe, dá 400', async () => {
      const send = (date: string) =>
        t.api().post('/api/opportunities').set(bearer(orgA.token)).send({
          title: 'Data inválida',
          summary: 'Um resumo com tamanho suficiente.',
          description: 'Uma descrição com mais de vinte caracteres.',
          category: 'saude',
          province: 'Luanda',
          municipality: 'Viana',
          date,
          schedule: '08:00 – 12:00',
          commitment: 'pontual',
          spots: 3,
        });
      const past = await send(inDays(-1)).expect(400);
      expect(past.body.message).toEqual([
        'date: A data não pode ser anterior a hoje',
      ]);
      const impossible = await send('2027-02-30').expect(400);
      expect(impossible.body.message[0]).toMatch(/^date: /);
      await send(inDays(0)).expect(201); // hoje serve
    });

    it('valida os limites de cada campo', async () => {
      const res = await t
        .api()
        .post('/api/opportunities')
        .set(bearer(orgA.token))
        .send({
          title: 'Curt',
          summary: 'curto',
          description: 'curta',
          category: 'xpto',
          province: 'Lisboa',
          municipality: 'L',
          date: inDays(3),
          schedule: 'ok',
          commitment: 'semanal',
          spots: 0,
          requirements: Array.from({ length: 11 }, () => 'requisito'),
        })
        .expect(400);
      const fields = (res.body.message as string[]).map((m) => m.split(':')[0]);
      expect(new Set(fields)).toEqual(
        new Set([
          'title',
          'summary',
          'description',
          'category',
          'province',
          'municipality',
          'schedule',
          'commitment',
          'spots',
          'requirements',
        ]),
      );
    });
  });

  describe('editar e apagar', () => {
    it('CA-12: outra organização não vê as candidaturas, nem edita, nem apaga (404)', async () => {
      const opportunity = await t.publish(orgA);
      await t.apply(volunteer, opportunity.id);
      await t
        .api()
        .get(`/api/opportunities/${opportunity.id}/applications`)
        .set(bearer(orgB.token))
        .expect(404);
      await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgB.token))
        .send({ spots: 9 })
        .expect(404);
      await t
        .api()
        .delete(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgB.token))
        .expect(404);
      // A dona vê-as
      const own = await t
        .api()
        .get(`/api/opportunities/${opportunity.id}/applications`)
        .set(bearer(orgA.token))
        .expect(200);
      expect(own.body).toHaveLength(1);
    });

    it('CA-13: com 42 vagas ocupadas, reduzir as vagas para 10 dá 409 e nada muda', async () => {
      const opportunity = await t.publish(orgA, { spots: 50 });
      // 42 voluntários inscritos, directamente na base de dados
      await t.dataSource.query(
        `WITH volunteers AS (
           INSERT INTO users (name, email, password_hash, role, terms_accepted_at)
           SELECT 'Voluntário ' || n, 'ca13-' || n || '@example.com', 'x', 'voluntario', now()
             FROM generate_series(1, 42) AS n
           RETURNING id)
         INSERT INTO applications (opportunity_id, user_id) SELECT $1, id FROM volunteers`,
        [opportunity.id],
      );
      await t.dataSource.query(
        'UPDATE opportunities SET spots_taken = 42 WHERE id = $1',
        [opportunity.id],
      );

      const res = await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({ spots: 10, title: 'Um título novo que não pode ficar' })
        .expect(409);
      expect(res.body.message).toBe(
        'Não podes reduzir as vagas para menos de 42: já estão ocupadas por voluntários',
      );
      const after = await t
        .api()
        .get(`/api/opportunities/${opportunity.id}`)
        .expect(200);
      expect(after.body).toMatchObject({
        spots: 50,
        spotsTaken: 42,
        title: opportunity.title,
      });

      await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({ spots: 42 })
        .expect(200);
    });

    it('RN-23: edita qualquer campo, menos o id, a organização e as vagas ocupadas', async () => {
      const opportunity = await t.publish(orgA);
      const { body } = await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({
          category: 'saude',
          commitment: 'recorrente',
          requirements: ['Maior de 18 anos'],
          id: 'outro-id',
          organization: orgB.organizationId,
          spotsTaken: 3,
        })
        .expect(200);
      expect(body).toMatchObject({
        id: opportunity.id,
        category: 'saude',
        commitment: 'recorrente',
        requirements: ['Maior de 18 anos'],
        organization: { id: orgA.organizationId },
        spotsTaken: 0,
      });
      // Só campos que não se podem mudar: nada para alterar
      await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({ spotsTaken: 3 })
        .expect(400);
    });

    it('RN-22: uma data nova no passado é recusada; a que já tinha pode ser reenviada', async () => {
      const opportunity = await t.publish(orgA);
      const past = await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({ date: inDays(-2) })
        .expect(400);
      expect(past.body.message).toEqual([
        'date: A data não pode ser anterior a hoje',
      ]);

      await t.setDate(opportunity.id, inDays(-5));
      await t
        .api()
        .patch(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .send({ date: inDays(-5), schedule: '09:00 – 12:00' })
        .expect(200);
    });

    it('CA-14: com voluntários inscritos não se apaga; depois de os recusar, 204', async () => {
      const opportunity = await t.publish(orgA);
      const other = await t.signUp('voluntario');
      const applications = [
        await t.apply(volunteer, opportunity.id),
        await t.apply(other, opportunity.id),
      ];
      const blocked = await t
        .api()
        .delete(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .expect(409);
      expect(blocked.body.message).toMatch(/voluntários inscritos/);

      for (const application of applications) {
        await t
          .api()
          .post(`/api/applications/${application.id}/reject`)
          .set(bearer(orgA.token))
          .expect(200);
      }
      await t
        .api()
        .delete(`/api/opportunities/${opportunity.id}`)
        .set(bearer(orgA.token))
        .expect(204);
      await t.api().get(`/api/opportunities/${opportunity.id}`).expect(404);
      // As candidaturas recusadas foram com ela
      const left = await t.dataSource.query(
        'SELECT 1 FROM applications WHERE opportunity_id = $1',
        [opportunity.id],
      );
      expect(left).toHaveLength(0);
    });

    it('um id que não existe, ou mal formado, é 404', async () => {
      const missing = await t
        .api()
        .get('/api/opportunities/nao-existe')
        .expect(404);
      expect(missing.body).toEqual({
        statusCode: 404,
        message: 'Oportunidade não encontrada',
        error: 'Not Found',
      });
      await t.api().get('/api/opportunities/N%C3%83O_V%C3%81LIDO').expect(404);
      // Um UUID bem formado que não existe também
      await t.api().get(`/api/opportunities/${randomUUID()}`).expect(404);
      await t
        .api()
        .patch('/api/opportunities/nao-existe')
        .set(bearer(orgA.token))
        .send({ spots: 3 })
        .expect(404);
    });
  });

  describe('pesquisa', () => {
    let health: Opportunity;
    let pastOne: Opportunity;
    let recurring: Opportunity;
    let full: Opportunity;

    beforeAll(async () => {
      health = await t.publish(orgB, {
        title: 'Campanha de rastreio de saúde em Viana',
        category: 'saude',
        province: 'Luanda',
        municipality: 'Viana',
        date: inDays(10),
        spots: 25,
      });
      pastOne = await t.publish(orgB, {
        title: 'Torneio de futebol que já passou',
        category: 'cultura',
        province: 'Huambo',
        municipality: 'Huambo',
        date: inDays(1),
      });
      await t.setDate(pastOne.id, inDays(-3));
      recurring = await t.publish(orgB, {
        title: 'Tardes de convívio no lar de idosos',
        category: 'inclusao',
        province: 'Benguela',
        municipality: 'Benguela',
        commitment: 'recorrente',
        date: inDays(1),
      });
      await t.setDate(recurring.id, inDays(-40)); // começou há mais de um mês e continua
      full = await t.publish(orgB, {
        title: 'Montagem de cabazes 100% solidários',
        category: 'comunidade',
        province: 'Huíla',
        municipality: 'Lubango',
        date: inDays(20),
        spots: 1,
      });
      await t.apply(volunteer, full.id);
    });

    it('CA-16: "saude" encontra a "Campanha de rastreio de saúde"', async () => {
      for (const q of [
        'saude',
        'SAÚDE',
        'rastreio saude',
        'Bola na Rede',
        'viana',
        'luanda',
      ])
        expect(ids((await list(`q=${encodeURIComponent(q)}`)).body)).toContain(
          health.id,
        );
      expect(ids((await list('q=sapatos')).body)).toEqual([]);
    });

    it('RN-50: % e _ contam como texto, não como curingas', async () => {
      expect(ids((await list('q=%25')).body)).toEqual([full.id]);
      expect(ids((await list('q=_')).body)).toEqual([]);
    });

    it('CA-17: filtros vazios são ignorados', async () => {
      const plain = await list('');
      const empty = await list(
        'category=&province=&month=&commitment=&q=&organization=',
      );
      expect(empty.body).toEqual(plain.body);
    });

    it('CA-18: uma causa ou um mês inválidos dão 400 com o campo na mensagem', async () => {
      const category = await t
        .api()
        .get('/api/opportunities?category=xpto')
        .expect(400);
      expect(category.body.message).toHaveLength(1);
      expect(category.body.message[0]).toMatch(/^category: /);
      const month = await t
        .api()
        .get('/api/opportunities?month=2026-13')
        .expect(400);
      expect(month.body.message[0]).toMatch(/^month: /);
      for (const query of [
        'limit=101',
        'limit=0',
        'offset=-1',
        'available=talvez',
        'organization=xpto',
      ])
        await t.api().get(`/api/opportunities?${query}`).expect(400);
    });

    it('RN-24: por omissão só as futuras; as recorrentes contam sempre; as passadas pelo detalhe', async () => {
      const upcoming = ids(
        (await list(`organization=${orgB.organizationId}`)).body,
      );
      expect(upcoming).toEqual(
        expect.arrayContaining([health.id, recurring.id, full.id]),
      );
      expect(upcoming).not.toContain(pastOne.id);

      const all = ids(
        (await list(`organization=${orgB.organizationId}&upcoming=false`)).body,
      );
      expect(all).toContain(pastOne.id);
      await t.api().get(`/api/opportunities/${pastOne.id}`).expect(200);
    });

    it('RN-51: os filtros combinam-se', async () => {
      const month = inDays(10).slice(0, 7);
      const query = `category=saude&province=Luanda&month=${month}&commitment=pontual&organization=${orgB.organizationId}&available=true`;
      expect(ids((await list(query)).body)).toEqual([health.id]);
      const otherProvince = query.replace(
        'province=Luanda',
        `province=${encodeURIComponent('Huíla')}`,
      );
      expect(ids((await list(otherProvince)).body)).toEqual([]);
      // "só com vagas" tira a cheia, que continua visível sem o filtro (RN-33)
      expect(ids((await list('available=true')).body)).not.toContain(full.id);
      expect(ids((await list('')).body)).toContain(full.id);
    });

    it('RN-52: por data, da mais próxima; 50 por omissão, limit e offset', async () => {
      const { body } = await list('');
      const dates = (body as { date: string }[]).map((o) => o.date);
      expect(dates).toEqual([...dates].sort());
      const page = await list('limit=2&offset=1');
      expect(ids(page.body)).toEqual(ids(body).slice(1, 3));
    });

    it('RN-53: as facetas contam as futuras por província (21), causa (6) e mês', async () => {
      const { body } = await t.api().get('/api/facets').expect(200);
      expect(Object.keys(body.provinces)).toHaveLength(21);
      expect(body.provinces['Cuanza Norte']).toBe(0);
      expect(Object.keys(body.categories)).toEqual([
        'educacao',
        'saude',
        'ambiente',
        'inclusao',
        'cultura',
        'comunidade',
      ]);
      const months = (body.months as { value: string; count: number }[]).map(
        (m) => m.value,
      );
      expect(months).toEqual([...months].sort());

      const upcoming = await list('limit=100');
      expect(body.total).toBe(upcoming.body.length);
      const sum = (record: Record<string, number>) =>
        Object.values(record).reduce((a, b) => a + b, 0);
      expect(sum(body.provinces)).toBe(body.total);
      expect(sum(body.categories)).toBe(body.total);
      expect(body.provinces['Huambo']).toBe(0); // a única de Huambo já passou
    });

    it('RN-54: recomenda as futuras com vagas, sem candidatura activa, primeiro as causas em que participou', async () => {
      const someone = await t.signUp('voluntario');
      const env = await t.publish(orgA, {
        title: 'Plantação de árvores nativas em Cabinda',
        category: 'ambiente',
        date: inDays(60),
      });
      const envApplied = await t.publish(orgA, {
        title: 'Limpeza do mangal do Mussulo',
        category: 'ambiente',
        date: inDays(2),
      });
      await t.apply(someone, envApplied.id);

      const { body } = await t
        .api()
        .get('/api/me/recommendations?limit=20')
        .set(bearer(someone.token))
        .expect(200);
      const recommended = ids(body);
      expect(recommended[0]).toBe(env.id); // a mais distante, mas da causa em que participou
      expect(recommended).not.toContain(envApplied.id); // já se candidatou
      expect(recommended).not.toContain(full.id); // sem vagas
      expect(recommended).not.toContain(pastOne.id); // já decorreu
      const rest = (body as { date: string }[]).slice(1).map((o) => o.date);
      expect(rest).toEqual([...rest].sort());

      const three = await t
        .api()
        .get('/api/me/recommendations')
        .set(bearer(someone.token))
        .expect(200);
      expect(three.body).toHaveLength(3);
      await t
        .api()
        .get('/api/me/recommendations?limit=21')
        .set(bearer(someone.token))
        .expect(400);
      await t.api().get('/api/me/recommendations').expect(401);
      // As organizações também vêem recomendações
      await t
        .api()
        .get('/api/me/recommendations')
        .set(bearer(orgA.token))
        .expect(200);
    });
  });

  describe('catálogo e painel da organização', () => {
    it('as 6 causas, por ordem, e as 21 províncias', async () => {
      const categories = await t.api().get('/api/categories').expect(200);
      expect(categories.body[0]).toEqual({
        slug: 'educacao',
        label: 'Educação',
        description: 'Explicações, alfabetização e mentoria.',
        icon: 'book',
      });
      expect(categories.body.map((c: { slug: string }) => c.slug)).toEqual([
        'educacao',
        'saude',
        'ambiente',
        'inclusao',
        'cultura',
        'comunidade',
      ]);
      const provinces = await t.api().get('/api/provinces').expect(200);
      expect(provinces.body).toHaveLength(21);
      expect(provinces.body).toContain('Icolo e Bengo');
    });

    it('RN-57: a organização vê as suas oportunidades, passadas incluídas, com as candidaturas por estado', async () => {
      const org = await t.signUp('organizacao', 'Lar Esperança');
      const first = await t.publish(org);
      const second = await t.publish(org, { title: 'Outra acção do lar' });
      await t.setDate(second.id, inDays(-10));
      const application = await t.apply(volunteer, first.id);
      await t
        .api()
        .post(`/api/applications/${application.id}/confirm`)
        .set(bearer(org.token))
        .expect(200);

      const { body } = await t
        .api()
        .get('/api/me/opportunities')
        .set(bearer(org.token))
        .expect(200);
      expect(ids(body).sort()).toEqual([first.id, second.id].sort());
      const counts = body.find(
        (o: Opportunity) => o.id === first.id,
      ).applications;
      expect(counts).toEqual({
        pendente: 0,
        confirmada: 1,
        recusada: 0,
        cancelada: 0,
        concluida: 0,
      });
      await t
        .api()
        .get('/api/me/opportunities')
        .set(bearer(volunteer.token))
        .expect(403);
    });
  });
});

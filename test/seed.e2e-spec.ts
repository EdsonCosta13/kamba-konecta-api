import {
  DEMO_ORGANIZATION_EMAIL,
  DEMO_PASSWORD,
  DEMO_VOLUNTEER_EMAIL,
  seed,
} from '../src/database/seed';
import { bearer, createTestApp, type TestApp } from './support/app';
import { GENERATED_UUID } from './support/test-database';

// Secção 10: os dados de demonstração.
describe('Seed de demonstração (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    expect(await seed(t.dataSource)).toBe('seeded');
  });

  afterAll(async () => {
    await t?.close();
  });

  const count = async (sql: string) =>
    ((await t.dataSource.query(sql)) as { count: number }[])[0]!.count;

  // As vagas ocupadas do mock do frontend (server/utils/mock-data.ts), mais a que já passou
  const SPOTS_TAKEN: Record<string, [taken: number, spots: number]> = {
    'Limpeza da praia da Ilha de Luanda': [41, 60],
    'Explicações de Matemática no Cazenga': [7, 12],
    'Campanha de rastreio de saúde em Viana': [25, 25],
    'Tardes de convívio no lar de idosos': [3, 10],
    'Torneio de futebol juvenil no Huambo': [9, 20],
    'Montagem de cabazes de Natal': [18, 40],
    'Plantação de árvores nativas em Cabinda': [12, 35],
    'Alfabetização de adultos em Malanje': [2, 8],
    'Recolha de livros para a biblioteca do Sambizanga': [9, 15],
  };

  it('cria 8 organizações, 9 oportunidades e cerca de 45 voluntários', async () => {
    expect(await count('SELECT count(*) FROM organizations')).toBe(8);
    expect(await count('SELECT count(*) FROM opportunities')).toBe(9);
    expect(
      await count(`SELECT count(*) FROM users WHERE role = 'voluntario'`),
    ).toBe(46);
    const initials = await t.dataSource.query(
      'SELECT initials FROM organizations ORDER BY initials',
    );
    expect(initials.map((o: { initials: string }) => o.initials)).toEqual([
      'BR',
      'LE',
      'LH',
      'ML',
      'RS',
      'SM',
      'ST',
      'VM',
    ]);
  });

  it('as vagas ocupadas são as do mock e correspondem a candidaturas reais (RN-30)', async () => {
    const rows: {
      id: string;
      title: string;
      spots: number;
      spots_taken: number;
      applications: number;
    }[] = await t.dataSource.query(
      `SELECT o.id, o.title, o.spots, o.spots_taken,
              (SELECT count(*) FROM applications a
                WHERE a.opportunity_id = o.id AND a.status IN ('pendente', 'confirmada', 'concluida')) AS applications
         FROM opportunities o`,
    );
    expect(
      Object.fromEntries(rows.map((r) => [r.title, [r.spots_taken, r.spots]])),
    ).toEqual(SPOTS_TAKEN);
    for (const row of rows) {
      expect(row.id).toMatch(GENERATED_UUID);
      expect(row.applications).toBe(row.spots_taken);
    }
  });

  it('as contas de demonstração entram com a palavra-passe kamba2026', async () => {
    const volunteer = await t
      .api()
      .post('/api/auth/login')
      .send({ email: DEMO_VOLUNTEER_EMAIL, password: DEMO_PASSWORD })
      .expect(200);
    expect(volunteer.body.user.name).toBe('Ana Domingos');
    const stats = await t
      .api()
      .get('/api/me/stats')
      .set(bearer(volunteer.body.accessToken))
      .expect(200);
    expect(stats.body).toMatchObject({
      role: 'voluntario',
      hours: 6,
      completed: 1,
      active: 2,
    });

    const org = await t
      .api()
      .post('/api/auth/login')
      .send({ email: DEMO_ORGANIZATION_EMAIL, password: DEMO_PASSWORD })
      .expect(200);
    expect(org.body.user.organization).toMatchObject({
      name: 'Mar Limpo Angola',
      initials: 'ML',
    });
    const mine = await t
      .api()
      .get('/api/me/opportunities')
      .set(bearer(org.body.accessToken))
      .expect(200);
    expect(
      mine.body
        .map((o: { title: string }) => o.title)
        .sort((a: string, b: string) => a.localeCompare(b)),
    ).toEqual([
      'Limpeza da praia da Ilha de Luanda',
      'Recolha de livros para a biblioteca do Sambizanga',
    ]);
  });

  it('a campanha de saúde em Viana está cheia e continua visível (RN-33)', async () => {
    const visible = await t.api().get('/api/opportunities?q=viana').expect(200);
    const campaign = visible.body.find(
      (o: { title: string }) =>
        o.title === 'Campanha de rastreio de saúde em Viana',
    );
    expect(campaign).toBeDefined();
    const { body } = await t
      .api()
      .get(`/api/opportunities/${campaign.id}`)
      .expect(200);
    expect(body.spotsTaken).toBe(body.spots);
  });

  it('a oportunidade que já passou dá horas e histórico', async () => {
    const stats = await t.api().get('/api/stats').expect(200);
    expect(stats.body).toEqual({
      volunteers: 46,
      organizations: 8,
      hours: expect.any(Number),
      communities: 9,
    });
    expect(stats.body.hours).toBeGreaterThan(6);
  });

  it('sem --reset não repete; com --reset volta a criar tudo', async () => {
    expect(await seed(t.dataSource)).toBe('skipped');
    expect(await seed(t.dataSource, { reset: true })).toBe('seeded');
    expect(await count('SELECT count(*) FROM opportunities')).toBe(9);
    expect(await count('SELECT count(*) FROM users')).toBe(47);
    expect(await count('SELECT count(*) FROM categories')).toBe(6);
  });
});

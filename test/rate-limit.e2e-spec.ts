import {
  bearer,
  createTestApp,
  PASSWORD,
  type Account,
  type TestApp,
} from './support/app';

// RN-73: login, registo e renovação somam no máximo 10 pedidos por minuto e por IP; o resto
// da API conta por conta (aqui com um limite de 5, em vez de 100, para o teste ser curto).
describe('Limite de pedidos (e2e)', () => {
  let t: TestApp;
  let first: Account;
  let second: Account;

  beforeAll(async () => {
    process.env.THROTTLE_LIMIT = '5';
    t = await createTestApp({ throttle: true });
    // Dois registos: já contam 2 dos 10 pedidos de credenciais deste IP
    first = await t.signUp('voluntario');
    second = await t.signUp('voluntario');
  });

  afterAll(async () => {
    delete process.env.THROTTLE_LIMIT;
    await t?.close();
  });

  const tooMany = {
    statusCode: 429,
    message: 'Demasiados pedidos: tenta outra vez daqui a pouco',
    error: 'Too Many Requests',
  };

  it('as rotas de credenciais partilham 10 pedidos por minuto e por IP; o 11.º é 429 com Retry-After', async () => {
    const attempts = [
      ...Array.from({ length: 3 }, () =>
        t
          .api()
          .post('/api/auth/login')
          .send({ email: first.email, password: 'errada' }),
      ),
      ...Array.from({ length: 3 }, () =>
        t
          .api()
          .post('/api/auth/refresh')
          .send({ refreshToken: 'desconhecido' }),
      ),
      ...Array.from({ length: 2 }, () =>
        t.api().post('/api/auth/register').send({}),
      ),
    ];
    for (const attempt of attempts)
      expect((await attempt).status).not.toBe(429);

    const blocked = await t
      .api()
      .post('/api/auth/login')
      .send({ email: first.email, password: PASSWORD })
      .expect(429);
    expect(blocked.body).toEqual(tooMany);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    // As outras rotas têm um contador próprio
    await t.api().get('/api/opportunities').expect(200);
    await t.api().get('/health').expect(200);
  });

  it('as rotas com sessão contam por conta, somando todas as rotas', async () => {
    const routes = [
      '/api/auth/me',
      '/api/me/stats',
      '/api/me/applications',
      '/api/auth/me',
      '/api/me/recommendations',
    ];
    for (const route of routes)
      await t.api().get(route).set(bearer(first.token)).expect(200);

    const blocked = await t
      .api()
      .get('/api/me/stats')
      .set(bearer(first.token))
      .expect(429);
    expect(blocked.body).toEqual(tooMany);
    expect(blocked.headers['retry-after']).toBeDefined();

    // Outra conta, no mesmo IP, tem o seu próprio limite
    await t.api().get('/api/auth/me').set(bearer(second.token)).expect(200);
  });

  it('as rotas públicas contam por IP', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await t.api().get('/api/categories')).status);
    expect(statuses).toContain(429);
    // As sondas nunca são limitadas
    await t.api().get('/ready').expect(200);
  });
});

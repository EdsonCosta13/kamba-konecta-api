import { createHash } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { bearer, createTestApp, PASSWORD, type TestApp } from './support/app';

// Contas e sessão: RN-01 a RN-10, RN-70, RN-71; CA-01 a CA-04 e CA-20.
describe('Contas e sessão (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  const register = (body: Record<string, unknown>) =>
    t.api().post('/api/auth/register').send(body);

  describe('registo', () => {
    it('cria a conta e já inicia sessão (RN-01, RN-04)', async () => {
      const { body } = await register({
        name: '  Ana Domingos ',
        email: '  Ana.Domingos@Example.COM ',
        password: PASSWORD,
        role: 'voluntario',
        acceptTerms: true,
      }).expect(201);

      expect(body).toEqual({
        user: {
          id: expect.any(String),
          name: 'Ana Domingos',
          email: 'ana.domingos@example.com',
          role: 'voluntario',
          organization: null,
          createdAt: expect.stringMatching(/Z$/),
        },
        accessToken: expect.any(String),
        expiresIn: 900,
        refreshToken: expect.any(String),
      });
      const [row] = await t.dataSource.query(
        'SELECT terms_accepted_at FROM users WHERE id = $1',
        [body.user.id],
      );
      expect(row.terms_accepted_at).toBeInstanceOf(Date);
    });

    it('exige aceitar os termos e valida cada campo', async () => {
      const valid = {
        name: 'Ana',
        email: 'termos@example.com',
        password: PASSWORD,
        role: 'voluntario',
        acceptTerms: true,
      };
      const missing = await register({
        ...valid,
        acceptTerms: undefined,
      }).expect(400);
      expect(missing.body).toEqual({
        statusCode: 400,
        message: ['acceptTerms: Tens de aceitar os termos de utilização'],
        error: 'Bad Request',
      });
      await register({ ...valid, acceptTerms: false }).expect(400);

      const bad = await register({
        name: 'A',
        email: 'não-é-email',
        password: '12345',
        role: 'admin',
        acceptTerms: true,
      }).expect(400);
      const fields = (bad.body.message as string[]).map((m) => m.split(':')[0]);
      expect(fields.sort()).toEqual(['email', 'name', 'password', 'role']);

      const empty = await register({ acceptTerms: true }).expect(400);
      expect(empty.body.message).toEqual([
        'name: Campo obrigatório',
        'email: Campo obrigatório',
        'password: Campo obrigatório',
        'role: Campo obrigatório',
      ]);
    });

    it('CA-01: um email já registado, noutras maiúsculas, dá 409 e nenhuma conta nova', async () => {
      const body = {
        name: 'Primeira',
        email: 'repetido@example.com',
        password: PASSWORD,
        role: 'voluntario',
        acceptTerms: true,
      };
      await register(body).expect(201);
      const again = await register({
        ...body,
        name: 'Segunda',
        email: 'Repetido@EXAMPLE.com',
        role: 'organizacao',
      }).expect(409);
      expect(again.body.message).toBe('Já existe uma conta com este email');

      const [{ count }] = await t.dataSource.query(
        `SELECT count(*) FROM users WHERE lower(email) = 'repetido@example.com'`,
      );
      expect(count).toBe(1);
      // A organização da segunda tentativa também não ficou (RN-03)
      const orgs = await t.dataSource.query(
        `SELECT 1 FROM organizations WHERE name = 'Segunda'`,
      );
      expect(orgs).toHaveLength(0);
    });

    it('dois registos simultâneos com o mesmo email: um 201, outro 409', async () => {
      const body = {
        name: 'Simultânea',
        email: 'simultaneo@example.com',
        password: PASSWORD,
        role: 'voluntario',
        acceptTerms: true,
      };
      const statuses = (
        await Promise.all([register(body), register(body)])
      ).map((r) => r.status);
      expect(statuses.sort((a, b) => a - b)).toEqual([201, 409]);
    });

    it('CA-02: um registo de organização cria a conta e a organização, e /me mostra-a', async () => {
      const { body } = await register({
        name: 'Rede Solidária da Huíla',
        email: 'rede@example.com',
        password: PASSWORD,
        role: 'organizacao',
        acceptTerms: true,
      }).expect(201);
      const organization = {
        id: expect.any(String),
        name: 'Rede Solidária da Huíla',
        initials: 'RS',
      };
      expect(body.user.organization).toEqual(organization);

      const me = await t
        .api()
        .get('/api/auth/me')
        .set(bearer(body.accessToken))
        .expect(200);
      expect(me.body).toMatchObject({
        id: body.user.id,
        role: 'organizacao',
        organization,
      });
      const [row] = await t.dataSource.query(
        'SELECT owner_id FROM organizations WHERE id = $1',
        [body.user.organization.id],
      );
      expect(row.owner_id).toBe(body.user.id);
    });

    it('uma organização sem letras no nome não tem iniciais: 400 e nada criado', async () => {
      const bad = await register({
        name: '2024 · 25',
        email: 'sem-letras@example.com',
        password: PASSWORD,
        role: 'organizacao',
        acceptTerms: true,
      }).expect(400);
      expect(bad.body.message).toEqual([
        'name: O nome da organização tem de ter pelo menos uma letra',
      ]);
    });
  });

  describe('login', () => {
    it('entra pela rota real, sem ligar a maiúsculas no email', async () => {
      const account = await t.signUp('voluntario');
      const { body } = await t
        .api()
        .post('/api/auth/login')
        .send({ email: account.email.toUpperCase(), password: PASSWORD })
        .expect(200);
      expect(Object.keys(body).sort()).toEqual([
        'accessToken',
        'expiresIn',
        'refreshToken',
        'user',
      ]);
      await t
        .api()
        .get('/api/auth/me')
        .set(bearer(body.accessToken))
        .expect(200);
    });

    it('CA-03: email desconhecido e palavra-passe errada têm a mesma resposta', async () => {
      const account = await t.signUp('voluntario');
      const wrongPassword = await t
        .api()
        .post('/api/auth/login')
        .send({ email: account.email, password: 'errada-123' });
      const unknownEmail = await t
        .api()
        .post('/api/auth/login')
        .send({ email: 'ninguem@example.com', password: 'errada-123' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(unknownEmail.body).toEqual(wrongPassword.body);
      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        message: 'Email ou palavra-passe incorrectos',
        error: 'Unauthorized',
      });
    });

    it('RN-10: a força da palavra-passe só conta no registo', async () => {
      // Uma palavra-passe de 3 caracteres, de quando as regras eram outras
      const account = await t.signUp('voluntario');
      const hasher = t.app.get(PasswordHasher);
      await t.dataSource.query(
        'UPDATE users SET password_hash = $1 WHERE id = $2',
        [await hasher.hash('abc'), account.id],
      );
      await t
        .api()
        .post('/api/auth/login')
        .send({ email: account.email, password: 'abc' })
        .expect(200);
    });
  });

  describe('sessão', () => {
    it('sem sessão, 401 em português e com WWW-Authenticate', async () => {
      const res = await t.api().get('/api/auth/me').expect(401);
      expect(res.body).toEqual({
        statusCode: 401,
        message: 'Precisas de iniciar sessão para fazer isto',
        error: 'Unauthorized',
      });
      expect(res.headers['www-authenticate']).toMatch(/^Bearer/);

      const invalid = await t
        .api()
        .get('/api/auth/me')
        .set(bearer('nao.e.um.token'))
        .expect(401);
      expect(invalid.body.message).toBe(
        'Sessão inválida ou expirada: inicia sessão outra vez',
      );
    });

    it('RN-06: o refresh token troca-se por um par novo, uma única vez', async () => {
      const account = await t.signUp('voluntario');
      const { body } = await t
        .api()
        .post('/api/auth/refresh')
        .send({ refreshToken: account.refreshToken })
        .expect(200);
      expect(Object.keys(body).sort()).toEqual([
        'accessToken',
        'expiresIn',
        'refreshToken',
      ]);
      expect(body.refreshToken).not.toBe(account.refreshToken);
      await t
        .api()
        .get('/api/auth/me')
        .set(bearer(body.accessToken))
        .expect(200);
    });

    it('CA-04: um refresh token reutilizado termina a sessão inteira', async () => {
      const account = await t.signUp('voluntario');
      const refreshed = await t
        .api()
        .post('/api/auth/refresh')
        .send({ refreshToken: account.refreshToken })
        .expect(200);

      // Alguém usa outra vez o token já trocado: 401...
      await t
        .api()
        .post('/api/auth/refresh')
        .send({ refreshToken: account.refreshToken })
        .expect(401);
      // ...e o token mais recente dessa sessão também deixa de funcionar
      await t
        .api()
        .post('/api/auth/refresh')
        .send({ refreshToken: refreshed.body.refreshToken })
        .expect(401);
      // Os access tokens dessa sessão também, sem esperar que expirem
      await t
        .api()
        .get('/api/auth/me')
        .set(bearer(refreshed.body.accessToken))
        .expect(401);

      // As outras sessões da mesma conta continuam
      const other = await t
        .api()
        .post('/api/auth/login')
        .send({ email: account.email, password: PASSWORD })
        .expect(200);
      await t
        .api()
        .get('/api/auth/me')
        .set(bearer(other.body.accessToken))
        .expect(200);
    });

    it('RN-08: terminar sessão invalida o refresh token e o access token desse dispositivo', async () => {
      const account = await t.signUp('voluntario');
      await t
        .api()
        .post('/api/auth/logout')
        .send({ refreshToken: account.refreshToken })
        .expect(204);
      await t
        .api()
        .post('/api/auth/refresh')
        .send({ refreshToken: account.refreshToken })
        .expect(401);
      await t.api().get('/api/auth/me').set(bearer(account.token)).expect(401);
    });

    it('RN-08: um token desconhecido também dá 204', async () => {
      await t
        .api()
        .post('/api/auth/logout')
        .send({ refreshToken: 'nao-existe' })
        .expect(204);
      await t.api().post('/api/auth/logout').send({}).expect(400);
    });

    it('RN-09: o papel e a organização lêem-se da base de dados em cada pedido', async () => {
      const org = await t.signUp('organizacao');
      await t.publish(org);
      // A conta deixa de gerir a organização: o mesmo token, sem a organização
      await t.dataSource.query(
        'UPDATE organizations SET owner_id = NULL WHERE id = $1',
        [org.organizationId],
      );
      const me = await t
        .api()
        .get('/api/auth/me')
        .set(bearer(org.token))
        .expect(200);
      expect(me.body.organization).toBeNull();
      await t
        .api()
        .post('/api/opportunities')
        .set(bearer(org.token))
        .send({})
        .expect(403);

      // Uma conta apagada deixa de entrar logo
      await t.dataSource.query('DELETE FROM users WHERE id = $1', [org.id]);
      await t.api().get('/api/auth/me').set(bearer(org.token)).expect(401);
    });
  });

  describe('privacidade', () => {
    it('CA-20: nenhuma resposta com dados de uma conta contém o hash da palavra-passe', async () => {
      const volunteer = await t.signUp('voluntario');
      const org = await t.signUp('organizacao');
      const opportunity = await t.publish(org);
      await t.apply(volunteer, opportunity.id);

      const responses = await Promise.all([
        t
          .api()
          .post('/api/auth/login')
          .send({ email: volunteer.email, password: PASSWORD }),
        t.api().get('/api/auth/me').set(bearer(volunteer.token)),
        t.api().get('/api/auth/me').set(bearer(org.token)),
        t
          .api()
          .post('/api/auth/refresh')
          .send({ refreshToken: org.refreshToken }),
        t
          .api()
          .get(`/api/opportunities/${opportunity.id}/applications`)
          .set(bearer(org.token)),
        t.api().get('/api/me/applications').set(bearer(volunteer.token)),
      ]);
      const hashes: { password_hash: string }[] = await t.dataSource.query(
        'SELECT password_hash FROM users WHERE id IN ($1, $2)',
        [volunteer.id, org.id],
      );
      for (const response of responses) {
        expect(response.status).toBe(200);
        const text = JSON.stringify(response.body);
        for (const { password_hash } of hashes)
          expect(text).not.toContain(password_hash);
        expect(text).not.toMatch(/"password(Hash|_hash)?"/);
      }
    });

    it('RN-71: os refresh tokens guardam-se só como hash', async () => {
      const account = await t.signUp('voluntario');
      const rows: { id: string }[] = await t.dataSource.query(
        'SELECT id FROM refresh_tokens WHERE user_id = $1',
        [account.id],
      );
      expect(rows).toEqual([
        {
          id: createHash('sha256')
            .update(account.refreshToken)
            .digest('base64url'),
        },
      ]);
      expect(rows[0]!.id).not.toBe(account.refreshToken);
    });
  });

  describe('erros', () => {
    it('uma rota inexistente e um JSON mal formado respondem em português', async () => {
      const missing = await t.api().get('/api/nao-existe').expect(404);
      expect(missing.body).toEqual({
        statusCode: 404,
        message: 'Rota não encontrada',
        error: 'Not Found',
      });
      const invalid = await t
        .api()
        .post('/api/auth/login')
        .set('content-type', 'application/json')
        .send('{"email": ')
        .expect(400);
      expect(invalid.body.message).toBe('O corpo do pedido não é JSON válido');

      const huge = await t
        .api()
        .post('/api/auth/login')
        .send({ email: 'a@example.com', password: 'x'.repeat(200_000) })
        .expect(413);
      expect(huge.body).toEqual({
        statusCode: 413,
        message: 'O corpo do pedido é demasiado grande',
        error: 'Payload Too Large',
      });
    });

    it('as sondas ficam fora do prefixo /api', async () => {
      await t.api().get('/health').expect(200, { status: 'ok' });
      const ready = await t.api().get('/ready').expect(200);
      expect(ready.body.status).toBe('ok');
    });
  });
});

import { DataSource } from 'typeorm';
import { databaseEnvSchema } from '../src/config/env';
import { databaseOptions } from '../src/database/database.options';
import { createTestDatabase, GENERATED_UUID } from './support/test-database';

// O esquema só muda por migrações: correm numa base de dados vazia, deixam-na igual às
// entidades (gerar uma migração a seguir não encontraria diferenças) e desfazem-se.
describe('Migrações (e2e)', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let dataSource: DataSource;

  beforeAll(async () => {
    database = await createTestDatabase();
    dataSource = new DataSource(
      databaseOptions(databaseEnvSchema.parse({ DATABASE_URL: database.url })),
    );
    await dataSource.initialize();
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await database?.drop();
  });

  it('correm numa base de dados vazia', async () => {
    const applied = await dataSource.runMigrations();
    expect(applied.map((m) => m.name)).toEqual([
      'InitialSchema1796572196007',
      'OpportunityUuid1796720380914',
    ]);
  });

  it('deixam o esquema igual às entidades: uma migração nova não teria nada', async () => {
    const sql = await dataSource.driver.createSchemaBuilder().log();
    expect(sql.upQueries.map((q) => q.query)).toEqual([]);
  });

  it('criam as 6 causas pela ordem de apresentação e a extensão unaccent', async () => {
    const categories = await dataSource.query(
      'SELECT slug, label, icon FROM categories ORDER BY position',
    );
    expect(categories).toEqual([
      { slug: 'educacao', label: 'Educação', icon: 'book' },
      { slug: 'saude', label: 'Saúde', icon: 'activity' },
      { slug: 'ambiente', label: 'Ambiente', icon: 'leaf' },
      { slug: 'inclusao', label: 'Inclusão social', icon: 'smile' },
      { slug: 'cultura', label: 'Cultura e desporto', icon: 'music' },
      { slug: 'comunidade', label: 'Apoio comunitário', icon: 'home' },
    ]);
    const [{ result }] = await dataSource.query(
      `SELECT unaccent('Saúde Huíla Uíge') AS result`,
    );
    expect(result).toBe('Saude Huila Uige');
  });

  it('a base de dados recusa vagas ocupadas acima das vagas e horas fora das concluídas', async () => {
    const [org] = await dataSource.query(
      `INSERT INTO organizations (name, initials) VALUES ('Teste', 'T') RETURNING id`,
    );
    const [opportunity] = await dataSource.query(
      `INSERT INTO opportunities (title, summary, description, category_slug, organization_id,
                                  province, municipality, date, schedule, commitment, spots)
       VALUES ('Teste', 'Resumo', 'Descrição', 'saude', $1, 'Luanda', 'Viana', CURRENT_DATE, '08:00', 'pontual', 1)
       RETURNING id`,
      [org.id],
    );
    expect(opportunity.id).toMatch(GENERATED_UUID);
    await expect(
      dataSource.query(
        `UPDATE opportunities SET spots_taken = 2 WHERE id = $1`,
        [opportunity.id],
      ),
    ).rejects.toThrow(/CHK_opportunities_spots/);
    await expect(
      dataSource.query(
        `INSERT INTO organizations (name, initials) VALUES ('x', 'ab')`,
      ),
    ).rejects.toThrow(/CHK_organizations_initials/);
    await expect(
      dataSource.query(
        `INSERT INTO users (name, email, password_hash, role, terms_accepted_at)
         VALUES ('X', 'Maiusculas@example.com', 'x', 'voluntario', now())`,
      ),
    ).rejects.toThrow(/CHK_users_email_lowercase/);
    const [user] = await dataSource.query(
      `INSERT INTO users (name, email, password_hash, role, terms_accepted_at)
       VALUES ('X', 'x@example.com', 'x', 'voluntario', now()) RETURNING id`,
    );
    await expect(
      dataSource.query(
        `INSERT INTO applications (opportunity_id, user_id, status, hours) VALUES ($1, $2, 'pendente', 3)`,
        [opportunity.id, user.id],
      ),
    ).rejects.toThrow(/CHK_applications_completion/);
  });

  it('dão um UUID às oportunidades que tinham um slug, e as candidaturas seguem-no', async () => {
    await dataSource.query('DELETE FROM organizations; DELETE FROM users');
    await dataSource.undoLastMigration(); // volta aos slugs
    const [org] = await dataSource.query(
      `INSERT INTO organizations (name, initials) VALUES ('Mar Limpo', 'ML') RETURNING id`,
    );
    await dataSource.query(
      `INSERT INTO opportunities (id, title, summary, description, category_slug, organization_id,
                                  province, municipality, date, schedule, commitment, spots, spots_taken)
       SELECT slug, slug, 'Resumo', 'Descrição', 'ambiente', $1, 'Luanda', 'Belas', CURRENT_DATE, '08:00', 'pontual', 5, 2
         FROM unnest(ARRAY['limpeza-ilha-de-luanda', 'explicacoes-cazenga']) AS slug`,
      [org.id],
    );
    await dataSource.query(
      `INSERT INTO users (name, email, password_hash, role, terms_accepted_at)
       VALUES ('A', 'a@example.com', 'x', 'voluntario', now()), ('B', 'b@example.com', 'x', 'voluntario', now())`,
    );
    // Cada conta candidata-se às duas
    await dataSource.query(
      `INSERT INTO applications (opportunity_id, user_id)
       SELECT o.id, u.id FROM opportunities o CROSS JOIN users u`,
    );

    await dataSource.runMigrations();

    const opportunities: { id: string; title: string }[] =
      await dataSource.query('SELECT id, title FROM opportunities');
    expect(opportunities).toHaveLength(2);
    for (const { id } of opportunities) expect(id).toMatch(GENERATED_UUID);
    expect(opportunities[0]!.id).not.toBe(opportunities[1]!.id);
    const applications: { title: string; count: number }[] =
      await dataSource.query(
        `SELECT o.title, count(*) AS count FROM applications a
           JOIN opportunities o ON o.id = a.opportunity_id GROUP BY 1 ORDER BY 1`,
      );
    expect(applications).toEqual([
      { title: 'explicacoes-cazenga', count: 2 },
      { title: 'limpeza-ilha-de-luanda', count: 2 },
    ]);
    // A coluna `id` ficou no mesmo sítio: a primeira da tabela
    const [first] = await dataSource.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'opportunities' AND ordinal_position = (
          SELECT min(ordinal_position) FROM information_schema.columns WHERE table_name = 'opportunities')`,
    );
    expect(first.column_name).toBe('id');
  });

  it('desfazem-se e voltam a correr', async () => {
    await dataSource.query('DELETE FROM organizations');
    await dataSource.undoLastMigration();
    await dataSource.undoLastMigration();
    const tables = await dataSource.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'migrations'`,
    );
    expect(tables).toEqual([]);
    await dataSource.runMigrations();
    const sql = await dataSource.driver.createSchemaBuilder().log();
    expect(sql.upQueries).toEqual([]);
  });
});

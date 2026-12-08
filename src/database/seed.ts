import { PasswordHasher } from '@nestjs/authentication';
import type { DataSource, EntityManager } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import type {
  ApplicationStatus,
  CategorySlug,
  Commitment,
  UserRole,
} from '../catalog/catalog.constants';
import { today } from '../common/dates';
import { OpportunityEntity } from '../opportunities/opportunity.entity';
import { OrganizationEntity } from '../organizations/organization.entity';
import { UserEntity } from '../users/user.entity';

// Dados de demonstração: as organizações e oportunidades que o frontend usava como mock,
// com datas relativas a hoje (ficam sempre no futuro), voluntários e candidaturas reais
// por trás de cada vaga ocupada, e duas contas para entrar:
export const DEMO_PASSWORD = 'kamba2026';
export const DEMO_VOLUNTEER_EMAIL = 'voluntario@example.com';
export const DEMO_ORGANIZATION_EMAIL = 'organizacao@example.com';

const ORGANIZATIONS = [
  { key: 'ML', name: 'Mar Limpo Angola' },
  { key: 'SM', name: 'Associação Saber Mais' },
  { key: 'ST', name: 'Saúde Para Todos' },
  { key: 'LE', name: 'Lar Esperança' },
  { key: 'BR', name: 'Bola na Rede' },
  { key: 'RS', name: 'Rede Solidária Huíla' },
  { key: 'VM', name: 'Verde Maiombe' },
  { key: 'LH', name: 'Letras de Esperança' },
] as const;
type OrganizationKey = (typeof ORGANIZATIONS)[number]['key'];

interface SeedOpportunity {
  /** Só liga as candidaturas de demonstração: o id é um UUID gerado pela base de dados. */
  key: string;
  organization: OrganizationKey;
  /** Dias a partir de hoje (negativo: já aconteceu). */
  inDays: number;
  /** Vagas ocupadas, como no mock do frontend: as candidaturas da conta de demonstração contam. */
  taken: number;
  title: string;
  summary: string;
  description: string;
  category: CategorySlug;
  province: string;
  municipality: string;
  schedule: string;
  commitment: Commitment;
  spots: number;
  requirements: string[];
}

const OPPORTUNITIES: SeedOpportunity[] = [
  {
    key: 'limpeza-ilha-de-luanda',
    organization: 'ML',
    inDays: 6,
    taken: 41,
    title: 'Limpeza da praia da Ilha de Luanda',
    summary:
      'Junta-te a nós para recolher resíduos e sensibilizar os banhistas sobre a protecção do litoral.',
    description:
      'Uma manhã de acção ambiental na Ilha de Luanda. Vamos recolher e separar resíduos ao longo da praia, registar os tipos de lixo encontrados e conversar com os frequentadores sobre boas práticas. Luvas, sacos e água são fornecidos pela organização.',
    category: 'ambiente',
    province: 'Luanda',
    municipality: 'Ilha de Luanda',
    schedule: '07:30 – 11:30',
    commitment: 'pontual',
    spots: 60,
    requirements: [
      'Maior de 14 anos (menores acompanhados)',
      'Roupa confortável e protector solar',
      'Disponibilidade para toda a manhã',
    ],
  },
  {
    key: 'explicacoes-cazenga',
    organization: 'SM',
    inDays: 3,
    taken: 7,
    title: 'Explicações de Matemática no Cazenga',
    summary:
      'Apoia alunos do ensino primário e I ciclo a preparar as provas do trimestre.',
    description:
      'Procuramos voluntários para sessões de explicação em pequenos grupos, aos sábados, num centro comunitário do Cazenga. O objectivo é reforçar as bases de Matemática e criar hábitos de estudo. Damos uma breve formação inicial e materiais de apoio.',
    category: 'educacao',
    province: 'Luanda',
    municipality: 'Cazenga',
    schedule: '09:00 – 12:00 · aos sábados',
    commitment: 'recorrente',
    spots: 12,
    requirements: [
      'Ensino médio concluído',
      'Compromisso mínimo de 2 meses',
      'Paciência e gosto por ensinar',
    ],
  },
  {
    key: 'rastreio-saude-viana',
    organization: 'ST',
    inDays: 13,
    taken: 25,
    title: 'Campanha de rastreio de saúde em Viana',
    summary:
      'Ajuda na recepção, organização de filas e registo de dados numa campanha de rastreio gratuito.',
    description:
      'Em parceria com profissionais de saúde, vamos realizar medições de tensão arterial e glicemia. Os voluntários sem formação na área apoiam a logística, a recepção e a sensibilização. Profissionais de saúde voluntários são especialmente bem-vindos.',
    category: 'saude',
    province: 'Luanda',
    municipality: 'Viana',
    schedule: '08:00 – 14:00',
    commitment: 'pontual',
    spots: 25,
    requirements: ['Maior de 18 anos', 'Boa capacidade de comunicação'],
  },
  {
    key: 'lar-idosos-benguela',
    organization: 'LE',
    inDays: 4,
    taken: 3,
    title: 'Tardes de convívio no lar de idosos',
    summary:
      'Leitura, jogos e conversa com os residentes de um lar em Benguela.',
    description:
      'Muitos residentes recebem poucas visitas. Propomos tardes de convívio semanais com leitura em voz alta, jogos de tabuleiro e pequenas actividades manuais. Uma forma simples de fazer companhia e criar laços entre gerações.',
    category: 'inclusao',
    province: 'Benguela',
    municipality: 'Benguela',
    schedule: '15:00 – 17:30 · às quartas',
    commitment: 'recorrente',
    spots: 10,
    requirements: ['Maior de 16 anos', 'Disponibilidade semanal'],
  },
  {
    key: 'torneio-futebol-huambo',
    organization: 'BR',
    inDays: 20,
    taken: 9,
    title: 'Torneio de futebol juvenil no Huambo',
    summary:
      'Organiza e arbitra jogos de um torneio que promove o desporto e o fair-play entre jovens.',
    description:
      'Precisamos de ajuda com a montagem dos campos, arbitragem, controlo de resultados e animação. O torneio junta equipas de vários bairros e termina com uma cerimónia de entrega de prémios.',
    category: 'cultura',
    province: 'Huambo',
    municipality: 'Huambo',
    schedule: '08:00 – 17:00',
    commitment: 'pontual',
    spots: 20,
    requirements: [
      'Gosto por desporto',
      'Experiência de arbitragem é uma vantagem',
    ],
  },
  {
    key: 'cabazes-natal-lubango',
    organization: 'RS',
    inDays: 12,
    taken: 18,
    title: 'Montagem de cabazes de Natal',
    summary:
      'Recolha, triagem e montagem de cabazes alimentares para famílias carenciadas no Lubango.',
    description:
      'Durante dois dias vamos receber doações, separar os produtos e montar cabazes para distribuir a famílias identificadas pela paróquia local. Há tarefas para todos: logística, registo, carga e distribuição.',
    category: 'comunidade',
    province: 'Huíla',
    municipality: 'Lubango',
    schedule: '09:00 – 16:00',
    commitment: 'pontual',
    spots: 40,
    requirements: [
      'Maior de 16 anos',
      'Disponibilidade para pelo menos um dos dias',
    ],
  },
  {
    key: 'reflorestacao-cabinda',
    organization: 'VM',
    inDays: 27,
    taken: 12,
    title: 'Plantação de árvores nativas em Cabinda',
    summary:
      'Participa numa acção de reflorestação e aprende sobre a importância do Maiombe.',
    description:
      'Uma jornada de plantação de mudas de espécies nativas numa área degradada, com uma breve sessão de educação ambiental conduzida por técnicos florestais. Transporte a partir do centro da cidade incluído.',
    category: 'ambiente',
    province: 'Cabinda',
    municipality: 'Cabinda',
    schedule: '07:00 – 13:00',
    commitment: 'pontual',
    spots: 35,
    requirements: ['Calçado fechado', 'Garrafa de água reutilizável'],
  },
  {
    key: 'alfabetizacao-adultos-malanje',
    organization: 'LH',
    inDays: 9,
    taken: 2,
    title: 'Alfabetização de adultos em Malanje',
    summary:
      'Ensina a ler e escrever a adultos que não tiveram oportunidade de frequentar a escola.',
    description:
      'Turmas pequenas, ao fim da tarde, com um método testado e materiais fornecidos. Cada voluntário acompanha uma turma durante o trimestre, sempre com o apoio de um coordenador pedagógico.',
    category: 'educacao',
    province: 'Malanje',
    municipality: 'Malanje',
    schedule: '17:30 – 19:00 · terças e quintas',
    commitment: 'recorrente',
    spots: 8,
    requirements: ['Ensino médio concluído', 'Compromisso de 3 meses'],
  },
  {
    // Já aconteceu: dá histórico (participações concluídas e horas) ao painel e às estatísticas
    key: 'recolha-livros-sambizanga',
    organization: 'ML',
    inDays: -4,
    taken: 9,
    title: 'Recolha de livros para a biblioteca do Sambizanga',
    summary:
      'Recolha, triagem e catalogação de livros doados para a biblioteca comunitária.',
    description:
      'Um dia de trabalho para receber doações de livros, separá-los por idade e tema e prepará-los para as estantes da nova biblioteca comunitária do Sambizanga.',
    category: 'educacao',
    province: 'Luanda',
    municipality: 'Sambizanga',
    schedule: '09:00 – 15:00',
    commitment: 'pontual',
    spots: 15,
    requirements: ['Gosto por livros', 'Disponibilidade para o dia todo'],
  },
];

const FIRST_NAMES = [
  'Ana',
  'João',
  'Esperança',
  'Manuel',
  'Teresa',
  'Pedro',
  'Luzia',
  'Domingos',
  'Isabel',
  'Afonso',
  'Rosa',
  'Paulo',
  'Joana',
  'Mateus',
  'Helena',
];
const LAST_NAMES = [
  'Domingos',
  'Francisco',
  'Kiala',
  'Mbala',
  'Neto',
  'Sebastião',
  'Tavares',
  'Cassoma',
  'Lukoki',
  'Gaspar',
];

/** Insere os dados de demonstração. Com `reset`, apaga primeiro todas as contas e oportunidades. */
// A conta de demonstração: uma participação concluída (6 horas), uma confirmada e uma pendente
const DEMO_APPLICATIONS: {
  /** A `key` da oportunidade. */
  opportunity: string;
  status: ApplicationStatus;
  hours?: number;
  message?: string;
}[] = [
  { opportunity: 'recolha-livros-sambizanga', status: 'concluida', hours: 6 },
  {
    opportunity: 'limpeza-ilha-de-luanda',
    status: 'confirmada',
    message: 'Posso levar sacos extra.',
  },
  { opportunity: 'cabazes-natal-lubango', status: 'pendente' },
];

/** Voluntários de demonstração por trás das vagas ocupadas (a maior oportunidade tem 41). */
const CROWD_SIZE = 45;

/** Insere os dados de demonstração. Com `reset`, apaga primeiro todas as contas e oportunidades. */
export async function seed(
  dataSource: DataSource,
  { reset = false } = {},
): Promise<'seeded' | 'skipped'> {
  if (
    !reset &&
    (await dataSource
      .getRepository(UserEntity)
      .existsBy({ email: DEMO_VOLUNTEER_EMAIL }))
  )
    return 'skipped';

  // Um só hash para todas as contas de demonstração: cada scrypt custa ~0,3 s
  const passwordHash = await new PasswordHasher().hash(DEMO_PASSWORD);

  await dataSource.transaction(async (manager) => {
    if (reset) {
      // As causas ficam: são dados de referência, da migração
      await manager.query(
        'TRUNCATE applications, opportunities, organizations, users, refresh_tokens, refresh_token_revoked_families',
      );
    }
    await insertAll(manager, passwordHash);
  });
  return 'seeded';
}

async function insertAll(manager: EntityManager, passwordHash: string) {
  const users = manager.getRepository(UserEntity);
  const termsAcceptedAt = new Date();
  const account = (name: string, email: string, role: UserRole) => ({
    name,
    email,
    passwordHash,
    role,
    termsAcceptedAt,
  });

  const [volunteerId, orgAccountId, ...crowd] = (
    await users.insert([
      account('Ana Domingos', DEMO_VOLUNTEER_EMAIL, 'voluntario'),
      account('Mar Limpo Angola', DEMO_ORGANIZATION_EMAIL, 'organizacao'),
      ...Array.from({ length: CROWD_SIZE }, (_, i) =>
        account(
          `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[(i * 7) % LAST_NAMES.length]}`,
          `voluntario${i + 1}@example.com`,
          'voluntario',
        ),
      ),
    ])
  ).identifiers.map((row) => row.id as string);

  const organizationIds = new Map<OrganizationKey, string>();
  for (const { key, name } of ORGANIZATIONS) {
    const organization = await manager.getRepository(OrganizationEntity).save({
      name,
      initials: key,
      ownerId: key === 'ML' ? orgAccountId! : null,
    });
    organizationIds.set(key, organization.id);
  }

  const now = new Date();
  const todayInAngola = today(now);
  const applications: Partial<ApplicationEntity>[] = [];
  for (const [index, item] of OPPORTUNITIES.entries()) {
    const { key, organization, inDays, taken, category, ...fields } = item;
    const date = addDays(todayInAngola, inDays);
    const { identifiers } = await manager
      .getRepository(OpportunityEntity)
      .insert({
        ...fields,
        organizationId: organizationIds.get(organization)!,
        categorySlug: category,
        date,
      });
    const opportunityId = identifiers[0]!.id as string;

    // Numa acção que já passou, todos concluíram; a organização registou as horas no dia seguinte
    const past = inDays < 0;
    const completedAt = past ? completionTime(date, now) : null;
    const demo = DEMO_APPLICATIONS.filter((a) => a.opportunity === key);
    for (let i = 0; i < taken - demo.length; i++) {
      const status: ApplicationStatus = past
        ? 'concluida'
        : i % 4 === 3
          ? 'pendente'
          : 'confirmada';
      applications.push({
        opportunityId,
        userId: crowd[(index * 5 + i) % crowd.length]!,
        status,
        hours: past ? 4 + (i % 3) : null,
        completedAt,
      });
    }
    for (const application of demo) {
      applications.push({
        opportunityId,
        userId: volunteerId!,
        status: application.status,
        message: application.message ?? null,
        hours: application.hours ?? null,
        completedAt: application.status === 'concluida' ? completedAt : null,
      });
    }
  }
  await manager.getRepository(ApplicationEntity).insert(applications);

  // As vagas ocupadas contam as candidaturas reais (RN-30)
  await manager.query(
    `UPDATE opportunities o
        SET spots_taken = (SELECT count(*) FROM applications a
                            WHERE a.opportunity_id = o.id AND a.status IN ('pendente', 'confirmada', 'concluida'))`,
  );
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** O dia seguinte à acção, às 18:00 em Angola; nunca depois de agora. */
function completionTime(activityDate: string, now: Date): Date {
  const nextDay = new Date(`${addDays(activityDate, 1)}T18:00:00+01:00`);
  return nextDay < now ? nextDay : now;
}

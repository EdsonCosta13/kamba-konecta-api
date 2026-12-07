import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { DataSource, type SelectQueryBuilder } from 'typeorm';
import {
  APPLICATION_STATUSES,
  CATEGORY_SLUGS,
  PROVINCES,
  type ApplicationStatus,
  type CategorySlug,
  type Province,
} from '../catalog/catalog.constants';
import { nextMonthStart, today } from '../common/dates';
import { OPPORTUNITY_NOT_FOUND } from '../common/id.pipes';
import { PAST_DATE_MESSAGE } from '../common/schemas';
import { escapeLike, slugify, SLUG_MAX_LENGTH } from '../common/text';
import { isUniqueViolation } from '../database/pg-errors';
import type { AuthUser } from '../users/user.types';
import type {
  CreateOpportunityRequest,
  ListOpportunitiesQuery,
  UpdateOpportunityRequest,
} from './opportunities.schemas';
import { OpportunityEntity } from './opportunity.entity';
import {
  toOpportunityResponse,
  type ManagedOpportunityResponse,
  type OpportunityFacets,
  type OpportunityResponse,
} from './opportunity.response';

// Ainda vai acontecer (RN-24): as recorrentes contam sempre, as pontuais até ao próprio dia.
// CURRENT_DATE é o dia em Angola: a ligação usa o fuso Africa/Luanda (database.options.ts).
const UPCOMING = `(o.commitment = 'recorrente' OR o.date >= CURRENT_DATE)`;

// Estados que ocupam vaga: os de quem "participa" numa oportunidade (RN-30)
const TAKING_A_SPOT = `('pendente', 'confirmada', 'concluida')`;

// Sufixo aleatório para um id que já existe: "-" e 6 caracteres hexadecimais
const SUFFIX_LENGTH = 7;

@Injectable()
export class OpportunitiesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private get repository() {
    return this.dataSource.getRepository(OpportunityEntity);
  }

  /** Oportunidades com a organização, já com o JOIN: a base de todas as listagens. */
  private query(): SelectQueryBuilder<OpportunityEntity> {
    return this.repository
      .createQueryBuilder('o')
      .innerJoinAndSelect('o.organization', 'org');
  }

  async list(filters: ListOpportunitiesQuery): Promise<OpportunityResponse[]> {
    const qb = this.query();
    if (filters.upcoming) qb.andWhere(UPCOMING);
    if (filters.available) qb.andWhere('o.spots_taken < o.spots');
    if (filters.category)
      qb.andWhere('o.category_slug = :category', {
        category: filters.category,
      });
    if (filters.province)
      qb.andWhere('o.province = :province', { province: filters.province });
    if (filters.commitment)
      qb.andWhere('o.commitment = :commitment', {
        commitment: filters.commitment,
      });
    if (filters.organization)
      qb.andWhere('o.organization_id = :organization', {
        organization: filters.organization,
      });
    if (filters.month) {
      // Intervalo de datas em vez de to_char(): usa o índice de `date`
      qb.andWhere('o.date >= :monthStart AND o.date < :monthEnd', {
        monthStart: `${filters.month}-01`,
        monthEnd: nextMonthStart(filters.month),
      });
    }
    if (filters.q) {
      // Cada palavra tem de aparecer num dos campos, sem ligar a maiúsculas nem a acentos
      // (RN-50): "rastreio saude" encontra "Campanha de rastreio de saúde". `%` e `_` são
      // texto (escapeLike), não curingas.
      const words = filters.q.split(/\s+/).filter(Boolean).slice(0, 10);
      words.forEach((word, index) =>
        qb.andWhere(
          `unaccent(concat_ws(' ', o.title, o.summary, org.name, o.municipality, o.province)) ILIKE unaccent(:q${index})`,
          { [`q${index}`]: `%${escapeLike(word)}%` },
        ),
      );
    }
    const rows = await qb
      .orderBy('o.date', 'ASC')
      .addOrderBy('o.created_at', 'ASC')
      .addOrderBy('o.id', 'ASC')
      .limit(filters.limit)
      .offset(filters.offset)
      .getMany();
    return rows.map(toOpportunityResponse);
  }

  /** Quantas oportunidades futuras há por província, causa e mês (barra de pesquisa e mosaico). */
  async facets(): Promise<OpportunityFacets> {
    const rows: {
      province: Province;
      category: CategorySlug;
      month: string;
      count: number;
    }[] = await this.dataSource
      .createQueryBuilder()
      .select('o.province', 'province')
      .addSelect('o.category_slug', 'category')
      .addSelect(`to_char(o.date, 'YYYY-MM')`, 'month')
      .addSelect('count(*)', 'count')
      .from(OpportunityEntity, 'o')
      .where(UPCOMING)
      .groupBy('1, 2, 3')
      .getRawMany();

    const provinces = Object.fromEntries(
      PROVINCES.map((p) => [p, 0]),
    ) as Record<Province, number>;
    const categories = Object.fromEntries(
      CATEGORY_SLUGS.map((c) => [c, 0]),
    ) as Record<CategorySlug, number>;
    const months = new Map<string, number>();
    let total = 0;
    for (const row of rows) {
      total += row.count;
      provinces[row.province] = (provinces[row.province] ?? 0) + row.count;
      categories[row.category] = (categories[row.category] ?? 0) + row.count;
      months.set(row.month, (months.get(row.month) ?? 0) + row.count);
    }
    return {
      total,
      provinces,
      categories,
      // AAAA-MM: a ordem alfabética é a cronológica
      months: [...months.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, count]) => ({ value, count })),
    };
  }

  async findOne(id: string): Promise<OpportunityResponse> {
    const row = await this.query().where('o.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException(OPPORTUNITY_NOT_FOUND);
    return toOpportunityResponse(row);
  }

  /**
   * Recomendações (RN-54): futuras, com vagas e sem candidatura activa (não cancelada) da conta;
   * primeiro as das causas em que já participou (candidaturas pendentes, confirmadas ou
   * concluídas), depois as mais próximas.
   */
  async recommendedFor(
    user: AuthUser,
    limit: number,
  ): Promise<OpportunityResponse[]> {
    const rows = await this.query()
      .where(UPCOMING)
      .andWhere('o.spots_taken < o.spots')
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM applications a WHERE a.opportunity_id = o.id AND a.user_id = :userId AND a.status <> 'cancelada')`,
      )
      .addSelect(
        `CASE WHEN o.category_slug IN (
           SELECT op.category_slug FROM applications a JOIN opportunities op ON op.id = a.opportunity_id
            WHERE a.user_id = :userId AND a.status IN ${TAKING_A_SPOT}) THEN 0 ELSE 1 END`,
        'affinity',
      )
      .setParameter('userId', user.id)
      .orderBy('affinity', 'ASC')
      .addOrderBy('o.date', 'ASC')
      .addOrderBy('o.id', 'ASC')
      .limit(limit)
      .getMany();
    return rows.map(toOpportunityResponse);
  }

  /** As oportunidades da organização da conta (passadas incluídas), com as candidaturas por estado. */
  async listManaged(user: AuthUser): Promise<ManagedOpportunityResponse[]> {
    const organizationId = requireOrganization(user);
    const rows = await this.query()
      .where('o.organization_id = :organizationId', { organizationId })
      .orderBy('o.date', 'DESC')
      .addOrderBy('o.id', 'ASC')
      .getMany();
    if (rows.length === 0) return [];

    const counts: {
      opportunity_id: string;
      status: ApplicationStatus;
      count: number;
    }[] = await this.dataSource.query(
      `SELECT a.opportunity_id, a.status, count(*) AS count
         FROM applications a
         JOIN opportunities o ON o.id = a.opportunity_id
        WHERE o.organization_id = $1
        GROUP BY 1, 2`,
      [organizationId],
    );
    return rows.map((row) => {
      const applications = Object.fromEntries(
        APPLICATION_STATUSES.map((s) => [s, 0]),
      ) as Record<ApplicationStatus, number>;
      for (const count of counts)
        if (count.opportunity_id === row.id)
          applications[count.status] = count.count;
      return { ...toOpportunityResponse(row), applications };
    });
  }

  /** Publica em nome da organização da conta (RN-20). A data já foi validada (RN-22). */
  async create(
    user: AuthUser,
    data: CreateOpportunityRequest,
  ): Promise<OpportunityResponse> {
    const organizationId = requireOrganization(user);
    const title = slugify(data.title) || 'oportunidade';

    // O id vem do título (RN-21); se já existir, leva um sufixo aleatório, sem passar dos 80
    // caracteres. Insere e apanha a violação da chave primária em vez de procurar antes:
    // dois pedidos com o mesmo título podiam passar os dois a procura.
    for (let attempt = 0; attempt < 5; attempt++) {
      const id =
        attempt === 0
          ? title
          : `${slugify(data.title, SLUG_MAX_LENGTH - SUFFIX_LENGTH) || 'oportunidade'}-${randomBytes(3).toString('hex')}`;
      try {
        await this.repository.insert({
          id,
          organizationId,
          title: data.title,
          summary: data.summary,
          description: data.description,
          categorySlug: data.category,
          province: data.province,
          municipality: data.municipality,
          date: data.date,
          schedule: data.schedule,
          commitment: data.commitment,
          spots: data.spots,
          requirements: data.requirements,
        });
        return this.findOne(id);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new ConflictException(
      'Não foi possível gerar um identificador único: muda o título e tenta outra vez',
    );
  }

  /**
   * Altera os campos enviados (RN-23), num só UPDATE condicional: da organização da conta
   * (a de outra é um 404, RN-26), sem baixar as vagas abaixo das ocupadas (mesmo com
   * candidaturas a chegar ao mesmo tempo) e sem pôr uma data nova no passado (RN-22).
   * O `id` não muda com o título: os links partilhados continuam a funcionar.
   */
  async update(
    user: AuthUser,
    id: string,
    changes: UpdateOpportunityRequest,
  ): Promise<OpportunityResponse> {
    const organizationId = requireOrganization(user);
    const { category, ...rest } = changes;

    const qb = this.dataSource
      .createQueryBuilder()
      .update(OpportunityEntity)
      .set({ ...rest, ...(category ? { categorySlug: category } : {}) })
      .where('id = :id AND organization_id = :organizationId', {
        id,
        organizationId,
      });
    if (changes.spots !== undefined)
      qb.andWhere('spots_taken <= :spots', { spots: changes.spots });
    if (changes.date !== undefined)
      qb.andWhere(
        '(CAST(:date AS date) >= CURRENT_DATE OR date = CAST(:date AS date))',
        { date: changes.date },
      );
    const result = await qb.execute();

    if (!result.affected) {
      const current = await this.repository.findOneBy({ id, organizationId });
      if (!current) throw new NotFoundException(OPPORTUNITY_NOT_FOUND);
      if (
        changes.date !== undefined &&
        changes.date !== current.date &&
        changes.date < today()
      )
        throw new BadRequestException([`date: ${PAST_DATE_MESSAGE}`]);
      throw new ConflictException(
        `Não podes reduzir as vagas para menos de ${current.spotsTaken}: já estão ocupadas por voluntários`,
      );
    }
    return this.findOne(id);
  }

  /**
   * Só sem voluntários inscritos (RN-25): o DELETE condicional não apaga se `spots_taken > 0`,
   * mesmo que uma candidatura chegue ao mesmo tempo. As candidaturas canceladas e recusadas
   * vão com ela (ON DELETE CASCADE).
   */
  async remove(user: AuthUser, id: string): Promise<void> {
    const organizationId = requireOrganization(user);
    const result = await this.repository.delete({
      id,
      organizationId,
      spotsTaken: 0,
    });
    if (!result.affected) {
      const exists = await this.repository.existsBy({ id, organizationId });
      if (!exists) throw new NotFoundException(OPPORTUNITY_NOT_FOUND);
      throw new ConflictException(
        'Esta oportunidade tem voluntários inscritos: recusa as candidaturas ou espera que sejam canceladas antes de a apagar',
      );
    }
  }
}

/** A política já exige uma conta de organização; isto só estreita o tipo. */
function requireOrganization(user: AuthUser): string {
  if (!user.organizationId)
    throw new NotFoundException('Esta conta não gere nenhuma organização');
  return user.organizationId;
}

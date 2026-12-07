import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Not, type EntityManager } from 'typeorm';
import type { ApplicationStatus } from '../catalog/catalog.constants';
import { today } from '../common/dates';
import {
  APPLICATION_NOT_FOUND,
  OPPORTUNITY_NOT_FOUND,
} from '../common/id.pipes';
import { isUniqueViolation } from '../database/pg-errors';
import { OpportunityEntity } from '../opportunities/opportunity.entity';
import type { AuthUser } from '../users/user.types';
import { ApplicationEntity } from './application.entity';
import {
  toMyApplicationResponse,
  toReceivedApplicationResponse,
  type MyApplicationResponse,
  type ReceivedApplicationResponse,
} from './application.response';
import type { ApplyRequest, MyApplicationsQuery } from './applications.schemas';

const ALREADY_APPLIED = 'Já te candidataste a esta oportunidade';

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  pendente: 'pendente',
  confirmada: 'confirmada',
  recusada: 'recusada',
  cancelada: 'cancelada',
  concluida: 'concluída',
};

/** Uma mudança de estado feita pela organização. */
interface Review {
  action: string;
  from: ApplicationStatus[];
  to: ApplicationStatus;
  hours?: number;
  /** Concluir uma acção pontual só a partir do próprio dia. */
  onlyFromActivityDate?: boolean;
}

/**
 * Candidaturas. Cada mudança de estado é um UPDATE condicional (WHERE status IN ...), e as
 * que ocupam ou libertam uma vaga mudam `opportunities.spots_taken` na mesma transacção:
 * dois pedidos ao mesmo tempo nunca ocupam a mesma última vaga.
 */
@Injectable()
export class ApplicationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async apply(
    user: AuthUser,
    data: ApplyRequest,
  ): Promise<MyApplicationResponse> {
    let id: string;
    try {
      id = await this.dataSource.transaction(async (manager) => {
        // Ocupa a vaga primeiro: o UPDATE bloqueia a linha, e o seguinte reavalia a condição
        const taken = await manager
          .createQueryBuilder()
          .update(OpportunityEntity)
          .set({ spotsTaken: () => 'spots_taken + 1' })
          .where('id = :id', { id: data.opportunityId })
          .andWhere('spots_taken < spots')
          .andWhere(`(commitment = 'recorrente' OR date >= CURRENT_DATE)`)
          .execute();
        if (!taken.affected)
          await explainClosed(manager, data.opportunityId, user.id);

        const inserted = await manager.getRepository(ApplicationEntity).insert({
          opportunityId: data.opportunityId,
          userId: user.id,
          message: data.message || null,
        });
        return inserted.identifiers[0]!.id as string;
      });
    } catch (error) {
      // Uma candidatura activa (não cancelada) já existe: a transacção desfez a vaga ocupada
      if (isUniqueViolation(error, 'UQ_applications_active')) {
        throw new ConflictException(ALREADY_APPLIED);
      }
      throw error;
    }
    return this.findMine(user, id);
  }

  async cancel(user: AuthUser, id: string): Promise<MyApplicationResponse> {
    await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({ status: 'cancelada' })
        .where('id = :id AND user_id = :userId', { id, userId: user.id })
        .andWhere(`status IN ('pendente', 'confirmada')`)
        .returning('opportunity_id')
        .execute();
      if (!result.affected) {
        const current = await manager
          .getRepository(ApplicationEntity)
          .findOneBy({ id, userId: user.id });
        if (!current) throw new NotFoundException(APPLICATION_NOT_FOUND);
        throw new ConflictException(
          `Não é possível cancelar: a candidatura está ${STATUS_LABEL[current.status]}`,
        );
      }
      await releaseSpot(manager, opportunityIdOf(result.raw));
    });
    return this.findMine(user, id);
  }

  confirm(user: AuthUser, id: string) {
    return this.review(user, id, {
      action: 'confirmar',
      from: ['pendente'],
      to: 'confirmada',
    });
  }

  reject(user: AuthUser, id: string) {
    return this.review(user, id, {
      action: 'recusar',
      from: ['pendente', 'confirmada'],
      to: 'recusada',
    });
  }

  complete(user: AuthUser, id: string, hours: number) {
    return this.review(user, id, {
      action: 'concluir',
      from: ['confirmada'],
      to: 'concluida',
      hours,
      onlyFromActivityDate: true,
    });
  }

  async listMine(
    user: AuthUser,
    filters: MyApplicationsQuery,
  ): Promise<MyApplicationResponse[]> {
    const qb = this.mine(user);
    if (filters.status)
      qb.andWhere('a.status IN (:...statuses)', { statuses: filters.status });
    if (filters.upcoming)
      qb.andWhere(`(o.commitment = 'recorrente' OR o.date >= CURRENT_DATE)`);
    const rows = await qb
      .orderBy('o.date', 'ASC')
      .addOrderBy('a.created_at', 'DESC')
      .getMany();
    return rows.map(toMyApplicationResponse);
  }

  /** As candidaturas a uma oportunidade da organização da conta; 404 para a de outra. */
  async listForOpportunity(
    user: AuthUser,
    opportunityId: string,
  ): Promise<ReceivedApplicationResponse[]> {
    const organizationId = requireOrganization(user);
    const owns = await this.dataSource
      .getRepository(OpportunityEntity)
      .existsBy({ id: opportunityId, organizationId });
    if (!owns) throw new NotFoundException(OPPORTUNITY_NOT_FOUND);

    const rows = await this.dataSource
      .getRepository(ApplicationEntity)
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.user', 'u')
      .where('a.opportunity_id = :opportunityId', { opportunityId })
      .orderBy('a.created_at', 'ASC')
      .getMany();
    return rows.map(toReceivedApplicationResponse);
  }

  private async review(
    user: AuthUser,
    id: string,
    change: Review,
  ): Promise<ReceivedApplicationResponse> {
    const organizationId = requireOrganization(user);
    const dateRule = change.onlyFromActivityDate
      ? `AND (o.commitment = 'recorrente' OR o.date <= CURRENT_DATE)`
      : '';

    await this.dataSource.transaction(async (manager) => {
      // Só candidaturas às oportunidades desta organização, e só a partir dos estados permitidos
      const result = await manager
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({
          status: change.to,
          // Concluir regista as horas e o momento (as horas "deste mês" do painel)
          ...(change.hours !== undefined
            ? { hours: change.hours, completedAt: () => 'now()' }
            : {}),
        })
        .where('id = :id', { id })
        .andWhere('status IN (:...from)', { from: change.from })
        .andWhere(
          `opportunity_id IN (SELECT o.id FROM opportunities o WHERE o.organization_id = :organizationId ${dateRule})`,
          { organizationId },
        )
        .returning('opportunity_id')
        .execute();

      if (!result.affected) {
        const current = await manager
          .getRepository(ApplicationEntity)
          .createQueryBuilder('a')
          .innerJoinAndSelect('a.opportunity', 'o')
          .where('a.id = :id AND o.organization_id = :organizationId', {
            id,
            organizationId,
          })
          .getOne();
        if (!current) throw new NotFoundException(APPLICATION_NOT_FOUND);
        if (!change.from.includes(current.status)) {
          throw new ConflictException(
            `Não é possível ${change.action}: a candidatura está ${STATUS_LABEL[current.status]}`,
          );
        }
        throw new ConflictException(
          'Só podes concluir a participação a partir do dia da actividade',
        );
      }
      if (change.to === 'recusada')
        await releaseSpot(manager, opportunityIdOf(result.raw));
    });
    return this.findReceived(organizationId, id);
  }

  private mine(user: AuthUser) {
    return this.dataSource
      .getRepository(ApplicationEntity)
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.opportunity', 'o')
      .innerJoinAndSelect('o.organization', 'org')
      .where('a.user_id = :userId', { userId: user.id });
  }

  private async findMine(
    user: AuthUser,
    id: string,
  ): Promise<MyApplicationResponse> {
    const row = await this.mine(user).andWhere('a.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException(APPLICATION_NOT_FOUND);
    return toMyApplicationResponse(row);
  }

  private async findReceived(
    organizationId: string,
    id: string,
  ): Promise<ReceivedApplicationResponse> {
    const row = await this.dataSource
      .getRepository(ApplicationEntity)
      .createQueryBuilder('a')
      .innerJoinAndSelect('a.user', 'u')
      .innerJoin('a.opportunity', 'o')
      .where('a.id = :id AND o.organization_id = :organizationId', {
        id,
        organizationId,
      })
      .getOne();
    if (!row) throw new NotFoundException(APPLICATION_NOT_FOUND);
    return toReceivedApplicationResponse(row);
  }
}

/**
 * Porque é que não houve vaga, do motivo mais definitivo para o menos: não existe (404), já
 * decorreu, a pessoa já se candidatou, ou está cheia (409).
 */
async function explainClosed(
  manager: EntityManager,
  opportunityId: string,
  userId: string,
): Promise<never> {
  const opportunity = await manager
    .getRepository(OpportunityEntity)
    .findOneBy({ id: opportunityId });
  if (!opportunity) throw new NotFoundException(OPPORTUNITY_NOT_FOUND);
  if (opportunity.commitment === 'pontual' && opportunity.date < today())
    throw new ConflictException('Esta oportunidade já decorreu');
  const applied = await manager
    .getRepository(ApplicationEntity)
    .existsBy({ opportunityId, userId, status: Not('cancelada') });
  if (applied) throw new ConflictException(ALREADY_APPLIED);
  throw new ConflictException('Vagas esgotadas');
}

async function releaseSpot(manager: EntityManager, opportunityId: string) {
  await manager
    .createQueryBuilder()
    .update(OpportunityEntity)
    .set({ spotsTaken: () => 'spots_taken - 1' })
    .where('id = :id AND spots_taken > 0', { id: opportunityId })
    .execute();
}

/** `UPDATE ... RETURNING opportunity_id`: as linhas vêm em `raw`. */
function opportunityIdOf(raw: unknown): string {
  return (raw as { opportunity_id: string }[])[0]!.opportunity_id;
}

function requireOrganization(user: AuthUser): string {
  if (!user.organizationId)
    throw new NotFoundException('Esta conta não gere nenhuma organização');
  return user.organizationId;
}

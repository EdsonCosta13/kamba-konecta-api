import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../users/user.types';

/** A forma `PlatformStats` do frontend: os números da página inicial (RN-55). */
export interface PlatformStats {
  /** Contas de voluntário. */
  volunteers: number;
  /** Organizações registadas. */
  organizations: number;
  /** Horas registadas em participações concluídas. */
  hours: number;
  /** Comunidades com oportunidades: pares província + município distintos. */
  communities: number;
}

/** Painel do voluntário (RN-56). As "Próximas actividades" vêm de GET /api/me/applications. */
export interface VolunteerStats {
  role: 'voluntario';
  /** Horas de voluntariado, no total. */
  hours: number;
  /** Horas das participações concluídas no mês corrente (em Angola): o "+6 este mês". */
  hoursThisMonth: number;
  /** Participações concluídas. */
  completed: number;
  /** Candidaturas activas: pendentes e confirmadas. */
  active: number;
}

/** Painel da organização (RN-57). As oportunidades, por estado, vêm de GET /api/me/opportunities. */
export interface OrganizationStats {
  role: 'organizacao';
  /** Oportunidades publicadas, passadas incluídas. */
  opportunities: number;
  /** Pessoas distintas com candidatura pendente, confirmada ou concluída. */
  volunteers: number;
  /** Horas das participações concluídas nas suas oportunidades. */
  hours: number;
}

@Injectable()
export class StatsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async platform(): Promise<PlatformStats> {
    // "Cazenga" e "cazenga " são a mesma comunidade
    const [row] = await this.dataSource.query(
      `SELECT (SELECT count(*) FROM users WHERE role = 'voluntario') AS volunteers,
              (SELECT count(*) FROM organizations) AS organizations,
              (SELECT coalesce(sum(hours), 0) FROM applications WHERE status = 'concluida') AS hours,
              (SELECT count(DISTINCT (province, lower(trim(municipality)))) FROM opportunities) AS communities`,
    );
    return row as PlatformStats;
  }

  /** Os números do painel, conforme o tipo de conta. */
  async forUser(user: AuthUser): Promise<VolunteerStats | OrganizationStats> {
    if (user.role === 'organizacao') {
      const [row] = await this.dataSource.query(
        `SELECT (SELECT count(*) FROM opportunities WHERE organization_id = $1) AS opportunities,
                count(DISTINCT a.user_id) FILTER (WHERE a.status IN ('pendente', 'confirmada', 'concluida')) AS volunteers,
                coalesce(sum(a.hours) FILTER (WHERE a.status = 'concluida'), 0) AS hours
           FROM applications a
           JOIN opportunities o ON o.id = a.opportunity_id
          WHERE o.organization_id = $1`,
        [user.organizationId],
      );
      return { role: 'organizacao', ...row } as OrganizationStats;
    }
    // O mês corrente começa à meia-noite do dia 1 em Angola: a ligação usa o fuso Africa/Luanda
    const [row] = await this.dataSource.query(
      `SELECT coalesce(sum(hours) FILTER (WHERE status = 'concluida'), 0) AS hours,
              coalesce(sum(hours) FILTER (WHERE status = 'concluida' AND completed_at >= date_trunc('month', now())), 0) AS "hoursThisMonth",
              count(*) FILTER (WHERE status = 'concluida') AS completed,
              count(*) FILTER (WHERE status IN ('pendente', 'confirmada')) AS active
         FROM applications
        WHERE user_id = $1`,
      [user.id],
    );
    return { role: 'voluntario', ...row } as VolunteerStats;
  }
}

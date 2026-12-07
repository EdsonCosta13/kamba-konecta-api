import { z } from 'zod';

const count = z.number().int().min(0);

/** A forma `PlatformStats` do frontend: os números da página inicial (RN-55). */
export const platformStatsSchema = z
  .strictObject({
    volunteers: count.meta({
      description: 'Contas de voluntário',
      example: 46,
    }),
    organizations: count.meta({
      description: 'Organizações registadas',
      example: 8,
    }),
    hours: count.meta({
      description: 'Horas registadas nas participações concluídas',
      example: 45,
    }),
    communities: count.meta({
      description:
        'Comunidades com oportunidades: pares distintos de província e município',
      example: 9,
    }),
  })
  .meta({ id: 'PlatformStats', description: 'Os números da página inicial.' });
export type PlatformStats = z.infer<typeof platformStatsSchema>;

/** Painel do voluntário (RN-56). As "Próximas actividades" vêm de GET /api/me/applications. */
export const volunteerStatsSchema = z
  .strictObject({
    role: z.literal('voluntario'),
    hours: count.meta({
      description: 'Horas de voluntariado, no total',
      example: 6,
    }),
    hoursThisMonth: count.meta({
      description:
        'Horas das participações concluídas no mês corrente, em Angola: o "+6 este mês"',
      example: 6,
    }),
    completed: count.meta({
      description: 'Participações concluídas',
      example: 1,
    }),
    active: count.meta({
      description: 'Candidaturas activas: pendentes e confirmadas',
      example: 2,
    }),
  })
  .meta({ id: 'VolunteerStats', description: 'O painel de um voluntário.' });
export type VolunteerStats = z.infer<typeof volunteerStatsSchema>;

/** Painel da organização (RN-57). As oportunidades, por estado, vêm de GET /api/me/opportunities. */
export const organizationStatsSchema = z
  .strictObject({
    role: z.literal('organizacao'),
    opportunities: count.meta({
      description: 'Oportunidades publicadas, passadas incluídas',
      example: 2,
    }),
    volunteers: count.meta({
      description:
        'Pessoas distintas com uma candidatura pendente, confirmada ou concluída',
      example: 46,
    }),
    hours: count.meta({
      description: 'Horas doadas nas suas oportunidades',
      example: 45,
    }),
  })
  .meta({
    id: 'OrganizationStats',
    description: 'O painel de uma organização.',
  });
export type OrganizationStats = z.infer<typeof organizationStatsSchema>;

export const dashboardStatsSchema = z
  .discriminatedUnion('role', [volunteerStatsSchema, organizationStatsSchema])
  .meta({
    id: 'DashboardStats',
    description: 'Os números do painel: `role` diz qual das duas formas é.',
  });
export type DashboardStats = z.infer<typeof dashboardStatsSchema>;

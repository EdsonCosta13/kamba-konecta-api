import { z } from 'zod';
import {
  APPLICATION_STATUSES,
  CATEGORY_SLUGS,
  COMMITMENTS,
  PROVINCES,
  type CategorySlug,
  type Province,
} from '../catalog/catalog.constants';
import { OPPORTUNITY_ID_PATTERN } from '../common/schemas';
import { organizationSummarySchema } from '../users/user.types';
import type { OpportunityEntity } from './opportunity.entity';

const count = z.number().int().min(0);

/** Um objecto com uma contagem por cada chave: `{ pendente: 3, confirmada: 1, … }`. */
function countsBy<const K extends readonly string[]>(keys: K) {
  return z.strictObject(
    Object.fromEntries(keys.map((key) => [key, count])) as {
      [P in K[number]]: typeof count;
    },
  );
}

/** A forma `Opportunity` do frontend (shared/types), mais o id da organização. */
export const opportunitySchema = z
  .strictObject({
    id: z.string().regex(OPPORTUNITY_ID_PATTERN).meta({
      description:
        'O slug do título, também usado nos URLs do site. Não muda quando o título muda.',
      example: 'limpeza-ilha-de-luanda',
    }),
    title: z.string().meta({ example: 'Limpeza da praia da Ilha de Luanda' }),
    summary: z.string().meta({
      description: 'O resumo dos cartões',
      example:
        'Junta-te a nós para recolher resíduos e sensibilizar os banhistas sobre a protecção do litoral.',
    }),
    description: z.string().meta({
      example:
        'Uma manhã de acção ambiental na Ilha de Luanda. Vamos recolher e separar resíduos ao longo da praia.',
    }),
    category: z.enum(CATEGORY_SLUGS),
    organization: organizationSummarySchema,
    province: z.enum(PROVINCES).meta({ example: 'Luanda' }),
    municipality: z.string().meta({ example: 'Ilha de Luanda' }),
    date: z.iso.date().meta({
      description: 'AAAA-MM-DD. Numa oportunidade recorrente, o primeiro dia.',
      example: '2026-12-13',
    }),
    schedule: z.string().meta({
      description: 'O horário, em texto livre',
      example: '07:30 – 11:30',
    }),
    commitment: z.enum(COMMITMENTS).meta({
      description:
        '`pontual`: acontece na data. `recorrente`: começa na data e repete-se (ver `schedule`).',
    }),
    spots: z.number().int().min(1).meta({ description: 'Vagas', example: 60 }),
    spotsTaken: count.meta({
      description:
        'Vagas ocupadas: as candidaturas pendentes, confirmadas e concluídas',
      example: 41,
    }),
    requirements: z.array(z.string()).meta({
      example: [
        'Maior de 14 anos (menores acompanhados)',
        'Roupa confortável e protector solar',
      ],
    }),
  })
  .meta({
    id: 'Opportunity',
    description: 'Uma oportunidade de voluntariado.',
  });
export type OpportunityResponse = z.infer<typeof opportunitySchema>;

/** Para a organização: cada oportunidade com o número de candidaturas por estado. */
export const managedOpportunitySchema = z
  .strictObject({
    ...opportunitySchema.shape,
    applications: countsBy(APPLICATION_STATUSES).meta({
      description: 'Quantas candidaturas há em cada estado',
      example: {
        pendente: 10,
        confirmada: 31,
        recusada: 0,
        cancelada: 2,
        concluida: 0,
      },
    }),
  })
  .meta({
    id: 'ManagedOpportunity',
    description:
      'Uma oportunidade da organização da conta, com as candidaturas por estado.',
  });
export type ManagedOpportunityResponse = z.infer<
  typeof managedOpportunitySchema
>;

export const facetsSchema = z
  .strictObject({
    total: count.meta({ description: 'Oportunidades futuras', example: 8 }),
    provinces: countsBy(PROVINCES).meta({
      description: 'Por província: as 21, com zero onde não há nenhuma',
    }),
    categories: countsBy(CATEGORY_SLUGS).meta({
      description: 'Por causa: as 6',
    }),
    months: z
      .array(
        z.strictObject({
          value: z
            .string()
            .regex(/^\d{4}-\d{2}$/)
            .meta({ description: 'AAAA-MM', example: '2026-12' }),
          count,
        }),
      )
      .meta({
        description: 'Por mês: só os meses com oportunidades, por ordem',
      }),
  })
  .meta({
    id: 'OpportunityFacets',
    description:
      'Quantas oportunidades futuras há por província, causa e mês: os números da barra de pesquisa e do mosaico.',
  });
export type OpportunityFacets = z.infer<typeof facetsSchema>;

/** Precisa da organização carregada (innerJoinAndSelect). */
export function toOpportunityResponse(
  entity: OpportunityEntity,
): OpportunityResponse {
  const organization = entity.organization;
  if (!organization)
    throw new Error(`Oportunidade ${entity.id} sem a organização carregada`);
  return {
    id: entity.id,
    title: entity.title,
    summary: entity.summary,
    description: entity.description,
    category: entity.categorySlug as CategorySlug,
    organization: {
      id: organization.id,
      name: organization.name,
      initials: organization.initials,
    },
    // Validada na publicação e na edição (z.enum(PROVINCES))
    province: entity.province as Province,
    municipality: entity.municipality,
    date: entity.date,
    schedule: entity.schedule,
    commitment: entity.commitment,
    spots: entity.spots,
    spotsTaken: entity.spotsTaken,
    requirements: entity.requirements,
  };
}

import { z } from 'zod';
import {
  CATEGORY_SLUGS,
  COMMITMENTS,
  PROVINCES,
} from '../catalog/catalog.constants';
import {
  isoDateSchema,
  monthSchema,
  notPastDateSchema,
  queryParam,
  uuidSchema,
} from '../common/schemas';

export const listOpportunitiesQuerySchema = z.object({
  /** Texto livre: título, resumo, organização, município ou província, sem ligar a acentos. */
  q: queryParam(z.string().trim().max(100).optional()),
  category: queryParam(z.enum(CATEGORY_SLUGS).optional()),
  province: queryParam(z.enum(PROVINCES).optional()),
  month: queryParam(monthSchema.optional()),
  commitment: queryParam(z.enum(COMMITMENTS).optional()),
  organization: queryParam(uuidSchema.optional()),
  /** Por omissão só as que ainda vão acontecer (e as recorrentes). `false` inclui as passadas. */
  upcoming: queryParam(z.stringbool().default(true)),
  /** Só as que ainda têm vagas. */
  available: queryParam(z.stringbool().default(false)),
  limit: queryParam(z.coerce.number().int().min(1).max(100).default(50)),
  offset: queryParam(z.coerce.number().int().min(0).default(0)),
});
export type ListOpportunitiesQuery = z.infer<
  typeof listOpportunitiesQuerySchema
>;

const fields = {
  title: z.string().trim().min(5).max(140),
  summary: z.string().trim().min(10).max(280),
  description: z.string().trim().min(20).max(5000),
  category: z.enum(CATEGORY_SLUGS),
  province: z.enum(PROVINCES),
  municipality: z.string().trim().min(2).max(80),
  /** AAAA-MM-DD de um dia que exista. Numa recorrente, o primeiro dia. */
  date: isoDateSchema,
  schedule: z.string().trim().min(3).max(120),
  commitment: z.enum(COMMITMENTS),
  spots: z.number().int().min(1).max(10_000),
  requirements: z.array(z.string().trim().min(2).max(160)).max(10),
};

export const createOpportunitySchema = z
  .object({
    ...fields,
    // Hoje ou mais tarde, no fuso de Angola (RN-22, RN-60)
    date: notPastDateSchema,
    requirements: fields.requirements.default([]),
  })
  .meta({ id: 'CreateOpportunityRequest' });
export type CreateOpportunityRequest = z.infer<typeof createOpportunitySchema>;

// Sem `.default()` aqui: um campo ausente num PATCH não muda nada. Uma data passada só é
// recusada se for nova (o serviço compara-a com a guardada): reenviar o formulário inteiro
// de uma oportunidade que já decorreu não falha por causa da data que ela já tinha.
// `id`, `organization` e `spotsTaken` não fazem parte do esquema: são ignorados (RN-23).
export const updateOpportunitySchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nada para alterar')
  .meta({ id: 'UpdateOpportunityRequest' });
export type UpdateOpportunityRequest = z.infer<typeof updateOpportunitySchema>;

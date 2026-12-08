import { z } from 'zod';
import { APPLICATION_STATUSES } from '../catalog/catalog.constants';
import {
  OPPORTUNITY_ID_EXAMPLE,
  opportunityIdSchema,
  queryParam,
} from '../common/schemas';

export const applySchema = z
  .object({
    opportunityId: opportunityIdSchema.meta({
      description: 'O id (UUID) da oportunidade',
      example: OPPORTUNITY_ID_EXAMPLE,
    }),
    message: z.string().trim().max(500).optional().meta({
      description:
        'Uma mensagem opcional para a organização, até 500 caracteres',
      example: 'Já fui árbitro em torneios da escola.',
    }),
  })
  .meta({ id: 'ApplyRequest' });
export type ApplyRequest = z.infer<typeof applySchema>;

export const completeSchema = z
  .object({
    hours: z.number().int().min(1).max(1000).meta({
      description: 'As horas de voluntariado a registar, de 1 a 1000',
      example: 4,
    }),
  })
  .meta({ id: 'CompleteApplicationRequest' });
export type CompleteRequest = z.infer<typeof completeSchema>;

export const myApplicationsQuerySchema = z.object({
  /** Um ou vários estados separados por vírgulas: `?status=pendente,confirmada`. */
  status: queryParam(
    z
      .string()
      .transform((value) => value.split(',').map((s) => s.trim()))
      .pipe(z.array(z.enum(APPLICATION_STATUSES)).min(1))
      .optional(),
  ).meta({
    description: `Só as nestes estados, separados por vírgulas: ${APPLICATION_STATUSES.join(', ')}. Por omissão, todas.`,
    example: 'pendente,confirmada',
  }),
  /** Só as de oportunidades que ainda vão acontecer (e as recorrentes). */
  upcoming: queryParam(z.stringbool().default(false)).meta({
    description:
      '`true`: só as de oportunidades que ainda vão acontecer (as "Próximas actividades" do painel). Por omissão, `false`.',
    example: 'true',
  }),
});
export type MyApplicationsQuery = z.infer<typeof myApplicationsQuerySchema>;

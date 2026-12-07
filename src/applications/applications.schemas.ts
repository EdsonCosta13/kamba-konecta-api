import { z } from 'zod';
import { APPLICATION_STATUSES } from '../catalog/catalog.constants';
import { opportunityIdSchema, queryParam } from '../common/schemas';

export const applySchema = z
  .object({
    opportunityId: opportunityIdSchema,
    message: z.string().trim().max(500).optional(),
  })
  .meta({ id: 'ApplyRequest' });
export type ApplyRequest = z.infer<typeof applySchema>;

export const completeSchema = z
  .object({ hours: z.number().int().min(1).max(1000) })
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
  ),
  /** Só as de oportunidades que ainda vão acontecer (e as recorrentes). */
  upcoming: queryParam(z.stringbool().default(false)),
});
export type MyApplicationsQuery = z.infer<typeof myApplicationsQuerySchema>;

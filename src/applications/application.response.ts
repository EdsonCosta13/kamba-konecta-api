import { z } from 'zod';
import { APPLICATION_STATUSES } from '../catalog/catalog.constants';
import {
  opportunitySchema,
  toOpportunityResponse,
} from '../opportunities/opportunity.response';
import type { ApplicationEntity } from './application.entity';

const applicationBase = {
  id: z.uuid(),
  status: z.enum(APPLICATION_STATUSES).meta({
    description:
      '`pendente` → `confirmada` → `concluida`. Uma pendente ou confirmada passa a `cancelada` (pelo voluntário) ou `recusada` (pela organização). `recusada`, `cancelada` e `concluida` são finais.',
  }),
  message: z.string().nullable().meta({
    description: 'A mensagem do voluntário à organização',
    example: 'Já fui árbitro em torneios da escola.',
  }),
  hours: z.number().int().min(1).max(1000).nullable().meta({
    description: 'As horas de voluntariado registadas; só nas concluídas',
    example: null,
  }),
  createdAt: z.iso.datetime().meta({
    description: 'Quando o voluntário se candidatou (ISO 8601, UTC)',
    example: '2026-12-06T16:20:41.000Z',
  }),
  updatedAt: z.iso.datetime().meta({
    description: 'A última mudança de estado (ISO 8601, UTC)',
    example: '2026-12-06T16:20:41.000Z',
  }),
};

/** Para o voluntário: a candidatura com a oportunidade. */
export const myApplicationSchema = z
  .strictObject({ ...applicationBase, opportunity: opportunitySchema })
  .meta({
    id: 'MyApplication',
    description: 'Uma candidatura, vista pelo voluntário: com a oportunidade.',
  });
export type MyApplicationResponse = z.infer<typeof myApplicationSchema>;

/** Para a organização: a candidatura com o voluntário (RN-43). */
export const receivedApplicationSchema = z
  .strictObject({
    ...applicationBase,
    volunteer: z
      .strictObject({
        id: z.uuid(),
        name: z.string().meta({ example: 'Ana Domingos' }),
        email: z.email().meta({ example: 'voluntario@example.com' }),
      })
      .meta({
        description:
          'Quem se candidatou. O email só é visível às organizações a que a pessoa se candidatou.',
      }),
  })
  .meta({
    id: 'ReceivedApplication',
    description:
      'Uma candidatura recebida, vista pela organização: com o voluntário.',
  });
export type ReceivedApplicationResponse = z.infer<
  typeof receivedApplicationSchema
>;

/** Os campos comuns às duas formas. */
function base(
  entity: ApplicationEntity,
): Omit<MyApplicationResponse, 'opportunity'> {
  return {
    id: entity.id,
    status: entity.status,
    message: entity.message,
    hours: entity.hours,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}

/** Precisa de `opportunity` e `opportunity.organization` carregadas. */
export function toMyApplicationResponse(
  entity: ApplicationEntity,
): MyApplicationResponse {
  if (!entity.opportunity)
    throw new Error(`Candidatura ${entity.id} sem a oportunidade carregada`);
  return {
    ...base(entity),
    opportunity: toOpportunityResponse(entity.opportunity),
  };
}

/** Precisa de `user` carregado. */
export function toReceivedApplicationResponse(
  entity: ApplicationEntity,
): ReceivedApplicationResponse {
  if (!entity.user)
    throw new Error(`Candidatura ${entity.id} sem o voluntário carregado`);
  return {
    ...base(entity),
    volunteer: {
      id: entity.user.id,
      name: entity.user.name,
      email: entity.user.email,
    },
  };
}

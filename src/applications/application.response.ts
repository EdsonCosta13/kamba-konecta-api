import type { ApplicationStatus } from '../catalog/catalog.constants';
import {
  toOpportunityResponse,
  type OpportunityResponse,
} from '../opportunities/opportunity.response';
import type { ApplicationEntity } from './application.entity';

interface ApplicationBase {
  id: string;
  status: ApplicationStatus;
  message: string | null;
  hours: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Para o voluntário: a candidatura com a oportunidade. */
export interface MyApplicationResponse extends ApplicationBase {
  opportunity: OpportunityResponse;
}

/** Para a organização: a candidatura com o voluntário. */
export interface ReceivedApplicationResponse extends ApplicationBase {
  volunteer: { id: string; name: string; email: string };
}

function base(entity: ApplicationEntity): ApplicationBase {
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

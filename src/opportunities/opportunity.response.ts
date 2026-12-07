import type {
  ApplicationStatus,
  CategorySlug,
  Commitment,
} from '../catalog/catalog.constants';
import type { OrganizationSummary } from '../users/user.types';
import type { OpportunityEntity } from './opportunity.entity';

/** A forma `Opportunity` do frontend (shared/types), mais o id da organização. */
export interface OpportunityResponse {
  id: string;
  title: string;
  summary: string;
  description: string;
  category: CategorySlug;
  organization: OrganizationSummary;
  province: string;
  municipality: string;
  date: string;
  schedule: string;
  commitment: Commitment;
  spots: number;
  spotsTaken: number;
  requirements: string[];
}

/** Para a organização: cada oportunidade com o número de candidaturas por estado. */
export interface ManagedOpportunityResponse extends OpportunityResponse {
  applications: Record<ApplicationStatus, number>;
}

export interface OpportunityFacets {
  total: number;
  provinces: Record<string, number>;
  categories: Record<CategorySlug, number>;
  months: { value: string; count: number }[];
}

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
    province: entity.province,
    municipality: entity.municipality,
    date: entity.date,
    schedule: entity.schedule,
    commitment: entity.commitment,
    spots: entity.spots,
    spotsTaken: entity.spotsTaken,
    requirements: entity.requirements,
  };
}

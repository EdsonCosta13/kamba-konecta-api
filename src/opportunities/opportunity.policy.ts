import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../users/user.types';

/**
 * Quem pode publicar e gerir oportunidades. Que oportunidades cada organização gere é
 * decidido nas queries (WHERE organization_id = ...): a de outra organização é um 404.
 */
@Policy()
export class OpportunityPolicy {
  manage(user: AuthUser | null) {
    return user?.role === 'organizacao' && user.organizationId !== null;
  }
}

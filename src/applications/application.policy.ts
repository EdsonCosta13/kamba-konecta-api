import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../users/user.types';

/**
 * Quem se candidata e quem avalia. Que candidaturas cada um vê ou altera é decidido nas
 * queries (do próprio voluntário, ou das oportunidades da própria organização): as dos
 * outros respondem 404.
 */
@Policy()
export class ApplicationPolicy {
  /** Candidatar-se, ver e cancelar as próprias candidaturas. */
  volunteer(user: AuthUser | null) {
    return user?.role === 'voluntario';
  }

  /** Ver, confirmar, recusar e concluir as candidaturas às oportunidades da própria organização. */
  review(user: AuthUser | null) {
    return user?.role === 'organizacao' && user.organizationId !== null;
  }
}

import type { UserRole } from '../catalog/catalog.constants';

/**
 * O utilizador autenticado, carregado da base de dados em cada pedido (JwtAuth.validate):
 * uma mudança de papel ou de organização conta logo, sem esperar que o token expire.
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** A organização que a conta gere (só contas `organizacao`). */
  organizationId: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  initials: string;
}

/** O que a API devolve sobre uma conta: nunca o hash da palavra-passe. */
export interface UserResponse {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization: OrganizationSummary | null;
  createdAt: string;
}

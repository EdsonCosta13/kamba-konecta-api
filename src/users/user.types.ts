import { z } from 'zod';
import { USER_ROLES, type UserRole } from '../catalog/catalog.constants';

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

// As respostas são esquemas Zod: dão os tipos, a documentação OpenAPI e a verificação das
// respostas nos testes e2e. `strictObject`: um campo a mais (o hash da palavra-passe, por
// exemplo) falha nos testes.

export const organizationSummarySchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().meta({ example: 'Mar Limpo Angola' }),
    initials: z.string().meta({
      description: 'Iniciais para o avatar: 1 a 3 letras maiúsculas',
      example: 'ML',
    }),
  })
  .meta({ id: 'Organization', description: 'Uma organização.' });
export type OrganizationSummary = z.infer<typeof organizationSummarySchema>;

export const userResponseSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().meta({
      description:
        'O nome da pessoa; numa conta `organizacao`, o nome da organização',
      example: 'Ana Domingos',
    }),
    email: z.email().meta({ example: 'voluntario@example.com' }),
    role: z
      .enum(USER_ROLES)
      .meta({ description: 'Escolhido no registo; não muda' }),
    organization: organizationSummarySchema.nullable().meta({
      description:
        'A organização que a conta gere; `null` nas contas de voluntário',
    }),
    createdAt: z.iso.datetime().meta({
      description: 'Quando a conta foi criada (ISO 8601, UTC)',
      example: '2026-11-02T09:30:00.000Z',
    }),
  })
  .meta({
    id: 'User',
    description: 'Uma conta. Nunca inclui a palavra-passe nem o hash dela.',
  });
/** O que a API devolve sobre uma conta: nunca o hash da palavra-passe. */
export type UserResponse = z.infer<typeof userResponseSchema>;

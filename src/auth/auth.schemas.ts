import { z } from 'zod';
import { USER_ROLES } from '../catalog/catalog.constants';
import { emailSchema } from '../common/schemas';
import { hasInitialLetter } from '../common/text';

// `.meta()` só documenta (OpenAPI): não muda a validação.

export const registerSchema = z
  .object({
    /** Numa conta `organizacao`, o nome da organização (RN-03). */
    name: z.string().trim().min(2).max(120).meta({
      description:
        'O nome da pessoa; numa conta `organizacao`, o nome da organização, criada com a conta (tem de ter uma letra, para as iniciais)',
      example: 'Ana Domingos',
    }),
    email: emailSchema.meta({
      description: 'Guardado em minúsculas; um por conta',
      example: 'nova.conta@example.com',
    }),
    // Regras de força só no registo: palavras-passe antigas continuam a funcionar no login (RN-10)
    password: z.string().min(6).max(200).meta({ example: 'kamba2026' }),
    role: z.enum(USER_ROLES).meta({
      description: 'O tipo de conta; não muda depois',
      example: 'voluntario',
    }),
    acceptTerms: z
      .literal(true, {
        error: 'Tens de aceitar os termos de utilização',
      })
      .meta({ description: 'Os termos de utilização foram aceites' }),
  })
  .superRefine((data, ctx) => {
    // As iniciais do avatar (1 a 3 letras) saem do nome da organização
    if (data.role === 'organizacao' && !hasInitialLetter(data.name)) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'O nome da organização tem de ter pelo menos uma letra',
      });
    }
  })
  .meta({ id: 'RegisterRequest' });
export type RegisterRequest = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: emailSchema.meta({ example: 'voluntario@example.com' }),
    // Sem regras de comprimento mínimo: o login só compara com o hash guardado
    password: z.string().min(1).max(200).meta({
      description:
        'Sem mínimo de caracteres (RN-10). As contas de demonstração usam `kamba2026`.',
      example: 'kamba2026',
    }),
  })
  .meta({ id: 'LoginRequest' });
export type LoginRequest = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().min(1).max(512).meta({
      description:
        'O `refreshToken` da sessão. Cada um serve uma vez: depois de trocado, deixa de valer.',
      example: 'q_QBSjsz8BCvcm8htkYP5Q7r2mXcVd0aLkNw3uTfE9g',
    }),
  })
  .meta({ id: 'RefreshTokenRequest' });
export type RefreshTokenRequest = z.infer<typeof refreshTokenSchema>;

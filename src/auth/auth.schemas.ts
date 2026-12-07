import { z } from 'zod';
import { USER_ROLES } from '../catalog/catalog.constants';
import { emailSchema } from '../common/schemas';
import { hasInitialLetter } from '../common/text';

export const registerSchema = z
  .object({
    /** Numa conta `organizacao`, o nome da organização (RN-03). */
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    // Regras de força só no registo: palavras-passe antigas continuam a funcionar no login (RN-10)
    password: z.string().min(6).max(200),
    role: z.enum(USER_ROLES),
    acceptTerms: z.literal(true, {
      error: 'Tens de aceitar os termos de utilização',
    }),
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
    email: emailSchema,
    // Sem regras de comprimento mínimo: o login só compara com o hash guardado
    password: z.string().min(1).max(200),
  })
  .meta({ id: 'LoginRequest' });
export type LoginRequest = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z
  .object({ refreshToken: z.string().min(1).max(512) })
  .meta({ id: 'RefreshTokenRequest' });
export type RefreshTokenRequest = z.infer<typeof refreshTokenSchema>;

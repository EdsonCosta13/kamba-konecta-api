import { z } from 'zod';
import { today } from './dates';

/**
 * Parâmetro de query em que `?category=` (vazio) conta como ausente: os formulários GET
 * e o `useFetch` do frontend enviam os campos vazios. O esquema decide o resto
 * (`.optional()` ou `.default(...)`).
 */
export function queryParam<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema);
}

/** Id de uma oportunidade: o slug dos URLs. */
export const OPPORTUNITY_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,119}$/;
export const opportunityIdSchema = z
  .string()
  .regex(OPPORTUNITY_ID_PATTERN, 'Id de oportunidade inválido');

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidSchema = z.uuid();

/** AAAA-MM com um mês válido. */
export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido: usa AAAA-MM');

/** Email sem espaços nas pontas e em minúsculas: a unicidade não depende de maiúsculas (RN-02). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .meta({ format: 'email', maxLength: 254 });

/** AAAA-MM-DD de um dia que exista ("2027-02-30" não passa). */
export const isoDateSchema = z.iso.date({
  error: 'Data inválida: usa AAAA-MM-DD, com um dia que exista',
});

export const PAST_DATE_MESSAGE = 'A data não pode ser anterior a hoje';

/** Uma data de hoje em diante, no fuso de Angola (RN-22, RN-60). */
export const notPastDateSchema = isoDateSchema.refine(
  (date) => date >= today(),
  PAST_DATE_MESSAGE,
);

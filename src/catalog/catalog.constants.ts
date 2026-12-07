// Valores fixos do domínio, partilhados pelas entidades, pelos esquemas de validação e pela seed.

/** As 21 províncias de Angola (divisão político-administrativa de 2024). */
export const PROVINCES = [
  'Bengo',
  'Benguela',
  'Bié',
  'Cabinda',
  'Cuando',
  'Cuanza Norte',
  'Cuanza Sul',
  'Cubango',
  'Cunene',
  'Huambo',
  'Huíla',
  'Icolo e Bengo',
  'Luanda',
  'Lunda Norte',
  'Lunda Sul',
  'Malanje',
  'Moxico',
  'Moxico Leste',
  'Namibe',
  'Uíge',
  'Zaire',
] as const;
export type Province = (typeof PROVINCES)[number];

/** Causas: a tabela `categories` é preenchida pela migração inicial com estes slugs. */
export const CATEGORY_SLUGS = [
  'educacao',
  'saude',
  'ambiente',
  'inclusao',
  'cultura',
  'comunidade',
] as const;
export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

/** Pontual: acontece numa data. Recorrente: começa nessa data e repete-se (ver `schedule`). */
export const COMMITMENTS = ['pontual', 'recorrente'] as const;
export type Commitment = (typeof COMMITMENTS)[number];

export const USER_ROLES = ['voluntario', 'organizacao'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Ciclo de uma candidatura:
 * pendente → confirmada → concluida (a organização regista as horas)
 * pendente | confirmada → cancelada (pelo voluntário) | recusada (pela organização)
 * Ocupam vaga (opportunities.spots_taken): pendente, confirmada e concluida.
 */
export const APPLICATION_STATUSES = [
  'pendente',
  'confirmada',
  'recusada',
  'cancelada',
  'concluida',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

import { z } from 'zod';
import {
  CATEGORY_SLUGS,
  COMMITMENTS,
  PROVINCES,
} from '../catalog/catalog.constants';
import {
  isoDateSchema,
  monthSchema,
  notPastDateSchema,
  queryParam,
  uuidSchema,
} from '../common/schemas';

// Os filtros combinam-se (E lógico); um parâmetro vazio (`?category=`) conta como ausente.
// `.meta()` só documenta (OpenAPI): não muda a validação.
export const listOpportunitiesQuerySchema = z.object({
  /** Texto livre: título, resumo, organização, município ou província, sem ligar a acentos. */
  q: queryParam(z.string().trim().max(100).optional()).meta({
    description:
      'Pesquisa no título, resumo, organização, município e província, sem ligar a acentos nem a maiúsculas. Cada palavra (até 10) tem de aparecer num desses campos.',
    example: 'rastreio saude',
  }),
  category: queryParam(z.enum(CATEGORY_SLUGS).optional()).meta({
    description: 'Só as desta causa',
  }),
  province: queryParam(z.enum(PROVINCES).optional()).meta({
    description: 'Só as desta província, escrita como em `GET /api/provinces`',
  }),
  month: queryParam(monthSchema.optional()).meta({
    description:
      'AAAA-MM: só as com a data nesse mês (nas recorrentes, a data de início)',
    example: '2026-12',
  }),
  commitment: queryParam(z.enum(COMMITMENTS).optional()).meta({
    description: 'Só as pontuais ou só as recorrentes',
  }),
  organization: queryParam(uuidSchema.optional()).meta({
    description: 'Só as desta organização (o id)',
  }),
  /** Por omissão só as que ainda vão acontecer (e as recorrentes). `false` inclui as passadas. */
  upcoming: queryParam(z.stringbool().default(true)).meta({
    description:
      '`true` (por omissão): só as que ainda vão acontecer, isto é, as recorrentes e as pontuais de hoje em diante. `false` inclui as passadas.',
    example: 'true',
  }),
  /** Só as que ainda têm vagas. */
  available: queryParam(z.stringbool().default(false)).meta({
    description: '`true`: só as que ainda têm vagas. Por omissão, `false`.',
    example: 'false',
  }),
  limit: queryParam(z.coerce.number().int().min(1).max(100).default(50)).meta({
    description: 'Quantas devolver, de 1 a 100. Por omissão, 50.',
    example: 50,
  }),
  offset: queryParam(z.coerce.number().int().min(0).default(0)).meta({
    description: 'Quantas saltar, para paginar. Por omissão, 0.',
    example: 0,
  }),
});
export type ListOpportunitiesQuery = z.infer<
  typeof listOpportunitiesQuerySchema
>;

const fields = {
  title: z.string().trim().min(5).max(140).meta({
    description: 'O id da oportunidade sai do título, ao publicar',
    example: 'Limpeza do mangal do Mussulo',
  }),
  summary: z.string().trim().min(10).max(280).meta({
    description: 'O resumo dos cartões',
    example:
      'Recolha de plástico no mangal e registo das espécies encontradas.',
  }),
  description: z.string().trim().min(20).max(5000).meta({
    example:
      'Uma manhã de limpeza no mangal do Mussulo, com técnicos ambientais a explicar o ecossistema.',
  }),
  category: z.enum(CATEGORY_SLUGS).meta({ example: 'ambiente' }),
  province: z.enum(PROVINCES).meta({ example: 'Luanda' }),
  municipality: z.string().trim().min(2).max(80).meta({ example: 'Belas' }),
  /** AAAA-MM-DD de um dia que exista. Numa recorrente, o primeiro dia. */
  date: isoDateSchema.meta({
    description:
      'AAAA-MM-DD, de um dia que exista. Numa recorrente, o primeiro dia.',
    example: '2027-01-10',
  }),
  schedule: z.string().trim().min(3).max(120).meta({
    description: 'O horário, em texto livre',
    example: '08:00 – 12:00',
  }),
  commitment: z.enum(COMMITMENTS).meta({
    description:
      '`pontual`: acontece na data. `recorrente`: começa na data e repete-se (dizer como em `schedule`).',
    example: 'pontual',
  }),
  spots: z
    .number()
    .int()
    .min(1)
    .max(10_000)
    .meta({ description: 'Vagas', example: 25 }),
  requirements: z
    .array(z.string().trim().min(2).max(160))
    .max(10)
    .meta({ example: ['Calçado fechado'] }),
};

export const createOpportunitySchema = z
  .object({
    ...fields,
    // Hoje ou mais tarde, no fuso de Angola (RN-22, RN-60)
    date: notPastDateSchema.meta({
      description:
        'AAAA-MM-DD, de hoje em diante (em Angola). Numa recorrente, o primeiro dia.',
      example: '2027-01-10',
    }),
    requirements: fields.requirements.default([]),
  })
  .meta({
    id: 'CreateOpportunityRequest',
    description:
      'Uma oportunidade nova. `id`, `organization` e `spotsTaken` não se enviam: a API decide-os.',
  });
export type CreateOpportunityRequest = z.infer<typeof createOpportunitySchema>;

// Sem `.default()` aqui: um campo ausente num PATCH não muda nada. Uma data passada só é
// recusada se for nova (o serviço compara-a com a guardada): reenviar o formulário inteiro
// de uma oportunidade que já decorreu não falha por causa da data que ela já tinha.
// `id`, `organization` e `spotsTaken` não fazem parte do esquema: são ignorados (RN-23).
export const updateOpportunitySchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nada para alterar')
  .meta({
    id: 'UpdateOpportunityRequest',
    description:
      'Só os campos a mudar (pelo menos um). A data guardada pode ser reenviada mesmo que já tenha passado; uma data nova não pode ser anterior a hoje.',
  });
export type UpdateOpportunityRequest = z.infer<typeof updateOpportunitySchema>;

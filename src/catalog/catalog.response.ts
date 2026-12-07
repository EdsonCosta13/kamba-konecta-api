import { z } from 'zod';
import { CATEGORY_SLUGS, PROVINCES } from './catalog.constants';

export const categorySchema = z
  .strictObject({
    slug: z.enum(CATEGORY_SLUGS).meta({
      description: 'O identificador: o valor do filtro `category`',
    }),
    label: z.string().meta({ example: 'Educação' }),
    description: z
      .string()
      .meta({ example: 'Explicações, alfabetização e mentoria.' }),
    icon: z.string().meta({
      description: 'O nome do ícone no frontend',
      example: 'book',
    }),
  })
  .meta({ id: 'Category', description: 'Uma causa.' });
export type CategoryResponse = z.infer<typeof categorySchema>;

export const provincesSchema = z.array(z.enum(PROVINCES)).meta({
  description:
    'As 21 províncias de Angola, por ordem alfabética, escritas como os filtros e os formulários as esperam.',
});

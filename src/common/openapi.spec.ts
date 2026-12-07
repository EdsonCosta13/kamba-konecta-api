import { z } from 'zod';
import { zodOpenApiConverter } from './openapi';

describe('zodOpenApiConverter', () => {
  const child = z
    .strictObject({ id: z.uuid(), name: z.string() })
    .meta({ id: 'Child' });
  const parent = z
    .strictObject({
      count: z.int(),
      spots: z.number().int().min(1).max(10_000),
      date: z.iso.date(),
      at: z.iso.datetime(),
      email: z.email(),
      slug: z.string().regex(/^[a-z-]+$/),
      child: child.nullable(),
    })
    .meta({ id: 'Parent' });

  it('põe os esquemas com id em components e aponta para lá', () => {
    const result = zodOpenApiConverter(parent, { schemaType: 'output' })!;
    expect(result.schema).toEqual({ $ref: '#/definitions/Parent' });
    expect(Object.keys(result.components!)).toEqual(['Parent', 'Child']);
    expect(result.components!.Parent.properties.child).toEqual({
      nullable: true,
      allOf: [{ $ref: '#/definitions/Child' }],
    });
  });

  it('tira os limites de ±(2^53 − 1) dos inteiros, mas não os que o esquema define', () => {
    const { properties } = zodOpenApiConverter(parent, {
      schemaType: 'output',
    })!.components!.Parent;
    expect(properties.count).toEqual({ type: 'integer' });
    expect(properties.spots).toEqual({
      type: 'integer',
      minimum: 1,
      maximum: 10_000,
    });
  });

  it('tira a expressão regular dos formatos, mas não a de um padrão próprio', () => {
    const { components } = zodOpenApiConverter(parent, {
      schemaType: 'output',
    })!;
    const { properties } = components!.Parent;
    expect(properties.date).toEqual({ type: 'string', format: 'date' });
    expect(properties.at).toEqual({ type: 'string', format: 'date-time' });
    expect(properties.email).toEqual({ type: 'string', format: 'email' });
    expect(components!.Child.properties.id).toEqual({
      type: 'string',
      format: 'uuid',
    });
    expect(properties.slug).toEqual({ type: 'string', pattern: '^[a-z-]+$' });
  });

  it('converte a entrada ou a saída, conforme o pedido', () => {
    const query = z.object({
      upcoming: z.stringbool().default(true),
    });
    const input = zodOpenApiConverter(query, { schemaType: 'input' })!;
    expect(input.schema).toEqual(
      expect.objectContaining({
        properties: { upcoming: expect.objectContaining({ type: 'string' }) },
      }),
    );
  });

  it('deixa os esquemas que não são do Zod para o conversor por omissão', () => {
    const other = {
      '~standard': { vendor: 'valibot', version: 1, validate: () => ({}) },
    };
    expect(zodOpenApiConverter(other, { schemaType: 'input' })).toBeUndefined();
  });
});

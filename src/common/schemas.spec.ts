import { z } from 'zod';
import { registerSchema } from '../auth/auth.schemas';
import { listOpportunitiesQuerySchema } from '../opportunities/opportunities.schemas';
import { createOpportunitySchema } from '../opportunities/opportunities.schemas';
import { today } from './dates';
import { emailSchema, notPastDateSchema } from './schemas';

const messages = (result: z.ZodSafeParseResult<unknown>) =>
  result.success ? [] : result.error.issues.map((i) => i.path.join('.'));

describe('esquemas de validação', () => {
  it('o email fica sem espaços e em minúsculas (RN-02)', () => {
    expect(emailSchema.parse('  Ana@Example.COM ')).toBe('ana@example.com');
    expect(emailSchema.safeParse('ana@').success).toBe(false);
  });

  it('a data de uma oportunidade nova é de hoje em diante e existe (RN-22)', () => {
    expect(notPastDateSchema.safeParse(today()).success).toBe(true);
    expect(notPastDateSchema.safeParse('2020-01-01').success).toBe(false);
    expect(notPastDateSchema.safeParse('2099-02-30').success).toBe(false);
    expect(notPastDateSchema.safeParse('2096-02-29').success).toBe(true);
  });

  it('o registo exige os termos e, numa organização, um nome com letras', () => {
    const base = {
      name: 'Ana',
      email: 'ana@example.com',
      password: '123456',
      role: 'voluntario',
      acceptTerms: true,
    };
    expect(registerSchema.safeParse(base).success).toBe(true);
    expect(
      messages(registerSchema.safeParse({ ...base, acceptTerms: false })),
    ).toEqual(['acceptTerms']);
    expect(
      messages(
        registerSchema.safeParse({
          ...base,
          name: '2024',
          role: 'organizacao',
        }),
      ),
    ).toEqual(['name']);
    expect(registerSchema.safeParse({ ...base, name: '2024' }).success).toBe(
      true,
    );
  });

  it('os filtros vazios da listagem são ignorados (RN-51)', () => {
    const parsed = listOpportunitiesQuerySchema.parse({
      category: '',
      province: '',
      month: '',
      q: '',
      limit: '',
    });
    expect(parsed).toEqual({
      upcoming: true,
      available: false,
      limit: 50,
      offset: 0,
    });
    expect(
      messages(listOpportunitiesQuerySchema.safeParse({ month: '2026-13' })),
    ).toEqual(['month']);
    expect(
      listOpportunitiesQuerySchema.parse({
        upcoming: 'false',
        available: 'true',
      }),
    ).toMatchObject({ upcoming: false, available: true });
  });

  it('uma oportunidade nova tem requisitos vazios por omissão e ignora spotsTaken', () => {
    const parsed = createOpportunitySchema.parse({
      title: 'Limpeza da praia',
      summary: 'Recolha de resíduos na praia.',
      description: 'Uma manhã de recolha de resíduos na praia.',
      category: 'ambiente',
      province: 'Luanda',
      municipality: 'Ilha de Luanda',
      date: today(),
      schedule: '07:30 – 11:30',
      commitment: 'pontual',
      spots: 10,
      spotsTaken: 9,
    });
    expect(parsed.requirements).toEqual([]);
    expect(parsed).not.toHaveProperty('spotsTaken');
  });
});

import { nextMonthStart, today } from './dates';
import { escapeLike, hasInitialLetter, initialsOf, slugify } from './text';

describe('slugify', () => {
  it('tira acentos, pontuação e espaços', () => {
    expect(slugify('Explicações de Matemática no Cazenga!')).toBe(
      'explicacoes-de-matematica-no-cazenga',
    );
    expect(slugify('  Saúde — para   todos ')).toBe('saude-para-todos');
  });

  it('corta no comprimento máximo sem deixar hífen no fim', () => {
    expect(slugify('abc def ghi', 4)).toBe('abc');
  });
});

describe('initialsOf', () => {
  it('usa as duas primeiras palavras que contam', () => {
    expect(initialsOf('Mar Limpo Angola')).toBe('ML');
    expect(initialsOf('Rede Solidária da Huíla')).toBe('RS');
    expect(initialsOf('Associação de Estudantes')).toBe('AE');
    expect(initialsOf('Ética')).toBe('E');
    expect(initialsOf('Associação Saber Mais')).toBe('AS');
  });

  it('dá sempre 1 a 3 letras de A a Z, saltando o que não é letra', () => {
    expect(initialsOf('123 Ajuda Já')).toBe('AJ');
    expect(initialsOf('« Verde » Maiombe')).toBe('VM');
    expect(initialsOf('da de do')).toBe('D');
    for (const name of ['Mar Limpo Angola', 'Ética', '« Verde » Maiombe'])
      expect(initialsOf(name)).toMatch(/^[A-Z]{1,3}$/);
  });

  it('sem nenhuma letra, não há iniciais', () => {
    expect(hasInitialLetter('2024 · 25')).toBe(false);
    expect(hasInitialLetter('Lar 2')).toBe(true);
    expect(() => initialsOf('2024')).toThrow();
  });
});

describe('escapeLike', () => {
  it('escapa %, _ e \\', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
});

describe('datas', () => {
  it('today() usa o fuso de Angola (UTC+1)', () => {
    // 23:30 UTC de 31/12 já é 1 de Janeiro em Luanda
    expect(today(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(today(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12-31');
  });

  it('nextMonthStart() passa de ano em Dezembro', () => {
    expect(nextMonthStart('2026-12')).toBe('2027-01-01');
    expect(nextMonthStart('2026-02')).toBe('2026-03-01');
  });
});

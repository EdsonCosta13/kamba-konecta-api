/** Sem acentos: "Saúde" → "Saude". */
export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Comprimento máximo do id de uma oportunidade (RN-21), sufixo incluído. */
export const SLUG_MAX_LENGTH = 80;

/** Slug para URLs: "Limpeza da praia da Ilha de Luanda" → "limpeza-da-praia-da-ilha-de-luanda". */
export function slugify(value: string, maxLength = SLUG_MAX_LENGTH): string {
  return (
    stripAccents(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, maxLength)
      // Depois da linha anterior não há hífenes seguidos: no máximo um em cada ponta
      .replace(/^-|-$/g, '')
  );
}

// Palavras que não contam para as iniciais
const MINOR_WORDS = new Set([
  'a',
  'as',
  'o',
  'os',
  'de',
  'da',
  'das',
  'do',
  'dos',
  'e',
  'em',
  'na',
  'no',
  'para',
  'por',
]);

/** Primeira letra de A a Z (depois de tirar os acentos), em maiúscula. */
function firstLetter(value: string): string | undefined {
  return /[a-z]/i.exec(stripAccents(value))?.[0]?.toUpperCase();
}

/** Tem pelo menos uma letra de que se possam tirar iniciais (A a Z, com ou sem acento). */
export function hasInitialLetter(name: string): boolean {
  return firstLetter(name) !== undefined;
}

/**
 * Iniciais para o avatar: a primeira letra das duas primeiras palavras que não sejam
 * artigos nem preposições. "Rede Solidária da Huíla" → "RS". Sempre 1 a 3 letras de A a Z
 * (a base de dados exige-o): sem nenhuma letra, lança um erro; o registo valida-o antes.
 */
export function initialsOf(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter((word) => word && !MINOR_WORDS.has(word.toLowerCase()))
    .map(firstLetter)
    .filter((letter) => letter !== undefined)
    .slice(0, 2)
    .join('');
  const initials = letters || firstLetter(name);
  if (!initials) throw new Error(`"${name}" não tem letras para as iniciais`);
  return initials;
}

/** Escapa os caracteres especiais de LIKE (`%`, `_` e `\`), para pesquisar o texto tal como foi escrito. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

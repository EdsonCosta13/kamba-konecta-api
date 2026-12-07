import { QueryFailedError } from 'typeorm';

// Códigos de erro do PostgreSQL que a API traduz em respostas 4xx.
// https://www.postgresql.org/docs/current/errcodes-appendix.html
const UNIQUE_VIOLATION = '23505';

interface PgDriverError {
  code?: string;
  constraint?: string;
}

function driverError(error: unknown): PgDriverError | undefined {
  return error instanceof QueryFailedError
    ? (error.driverError as PgDriverError)
    : undefined;
}

/** Violação de unicidade; com `constraint`, só a dessa restrição ou índice. */
export function isUniqueViolation(
  error: unknown,
  constraint?: string,
): boolean {
  const pg = driverError(error);
  return (
    pg?.code === UNIQUE_VIOLATION &&
    (!constraint || pg.constraint === constraint)
  );
}

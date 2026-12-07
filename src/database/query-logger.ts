import { Logger } from '@nestjs/common';
import type { Logger as TypeOrmLogger } from 'typeorm';

/**
 * Registo das queries (DB_LOGGING=true) sem os parâmetros: eles trazem hashes de
 * palavras-passe e de refresh tokens, que nunca podem aparecer nos registos (RN-70, RN-71).
 * Com os parâmetros de fora, o SQL mostra só `$1`, `$2`...
 */
export class QueryLogger implements TypeOrmLogger {
  private readonly logger = new Logger('SQL');

  logQuery(query: string) {
    this.logger.debug(query);
  }

  logQueryError(error: string | Error, query: string) {
    const message = typeof error === 'string' ? error : error.message;
    this.logger.warn(`${message} — ${query}`);
  }

  logQuerySlow(time: number, query: string) {
    this.logger.warn(`Query lenta (${time} ms): ${query}`);
  }

  logSchemaBuild(message: string) {
    this.logger.log(message);
  }

  logMigration(message: string) {
    this.logger.log(message);
  }

  log(level: 'log' | 'info' | 'warn', message: unknown) {
    if (level === 'warn') this.logger.warn(message);
    else this.logger.log(message);
  }
}

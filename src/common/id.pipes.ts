import { NotFoundException, type PipeTransform } from '@nestjs/common';
import { OPPORTUNITY_ID_PATTERN, UUID_PATTERN } from './schemas';

/**
 * Um id no caminho com o formato errado não pode existir: responde 404, como um id que não
 * existe, em vez de 400. Assim o cliente vê sempre o mesmo para "não há tal coisa".
 */
class PathIdPipe implements PipeTransform<unknown, string> {
  constructor(
    private readonly pattern: RegExp,
    private readonly notFound: string,
  ) {}

  transform(value: unknown): string {
    if (typeof value !== 'string' || !this.pattern.test(value))
      throw new NotFoundException(this.notFound);
    return value;
  }
}

export const OPPORTUNITY_NOT_FOUND = 'Oportunidade não encontrada';
export const APPLICATION_NOT_FOUND = 'Candidatura não encontrada';

export const OpportunityIdPipe = new PathIdPipe(
  OPPORTUNITY_ID_PATTERN,
  OPPORTUNITY_NOT_FOUND,
);
export const ApplicationIdPipe = new PathIdPipe(
  UUID_PATTERN,
  APPLICATION_NOT_FOUND,
);

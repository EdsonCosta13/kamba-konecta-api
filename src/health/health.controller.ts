import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';

export const livenessSchema = z
  .strictObject({ status: z.literal('ok') })
  .meta({ id: 'Liveness' });

// Fora do prefixo /api (ver configureApp): /health e /ready, para sondas e balanceadores.
@ApiTags('health')
@Public()
@SkipThrottle()
@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: TypeOrmHealthIndicator,
  ) {}

  /** O processo responde. Não consulta a base de dados: reiniciar a API não a repara. */
  @Get('health')
  @ApiOperation({
    summary: 'Sonda de vida',
    description:
      'O processo responde. Não consulta a base de dados: quando ela falha, reiniciar a API não ajuda.',
  })
  @ApiOkResponse({ standardSchema: livenessSchema })
  live() {
    return { status: 'ok' };
  }

  /** Pronta para receber pedidos: a base de dados responde. 503 quando não. */
  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Sonda de prontidão',
    description:
      'Pronta para receber pedidos: a base de dados responde em 1,5 s. 503 quando não.',
  })
  ready() {
    return this.health.check([
      () => this.database.pingCheck('database', { timeout: 1500 }),
    ]);
  }
}

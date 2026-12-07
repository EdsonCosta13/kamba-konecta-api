import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiRateLimited, ApiSession } from '../common/openapi';
import type { AuthUser } from '../users/user.types';
import { dashboardStatsSchema, platformStatsSchema } from './stats.response';
import { StatsService } from './stats.service';

@ApiTags('stats')
@ApiRateLimited()
@Controller()
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('stats')
  @Public()
  @ApiOperation({
    summary: 'Os números da plataforma',
    description:
      'Os da página inicial: voluntários, organizações, horas e comunidades (RN-55).',
  })
  @ApiOkResponse({ standardSchema: platformStatsSchema })
  platform() {
    return this.stats.platform();
  }

  @Get('me/stats')
  @Can.Anyone()
  @ApiSession()
  @ApiOperation({
    summary: 'Os números do meu painel',
    description:
      'Conforme o tipo de conta: horas e participações do voluntário (RN-56), ou oportunidades, voluntários e horas da organização (RN-57). O campo `role` diz qual.',
  })
  @ApiOkResponse({ standardSchema: dashboardStatsSchema })
  mine(@CurrentUser() user: AuthUser) {
    return this.stats.forUser(user);
  }
}

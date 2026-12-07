import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../users/user.types';
import { StatsService } from './stats.service';

@ApiTags('stats')
@Controller()
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('stats')
  @Public()
  platform() {
    return this.stats.platform();
  }

  @Get('me/stats')
  @ApiBearerAuth()
  @Can.Anyone()
  mine(@CurrentUser() user: AuthUser) {
    return this.stats.forUser(user);
  }
}

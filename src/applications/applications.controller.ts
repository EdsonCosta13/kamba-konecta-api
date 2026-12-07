import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApplicationIdPipe, OpportunityIdPipe } from '../common/id.pipes';
import type { AuthUser } from '../users/user.types';
import { ApplicationPolicy } from './application.policy';
import {
  applySchema,
  completeSchema,
  myApplicationsQuerySchema,
  type ApplyRequest,
  type CompleteRequest,
  type MyApplicationsQuery,
} from './applications.schemas';
import { ApplicationsService } from './applications.service';

@ApiTags('applications')
@ApiBearerAuth()
@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  // --- Voluntário ---

  /** "Quero participar": ocupa uma vaga; 409 com as vagas esgotadas ou já candidato. */
  @Post('applications')
  @Can(ApplicationPolicy, 'volunteer')
  apply(
    @CurrentUser() user: AuthUser,
    @Body({ schema: applySchema }) body: ApplyRequest,
  ) {
    return this.applications.apply(user, body);
  }

  @Get('me/applications')
  @Can(ApplicationPolicy, 'volunteer')
  listMine(
    @CurrentUser() user: AuthUser,
    @Query({ schema: myApplicationsQuerySchema }) query: MyApplicationsQuery,
  ) {
    return this.applications.listMine(user, query);
  }

  @Post('applications/:id/cancel')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'volunteer')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
  ) {
    return this.applications.cancel(user, id);
  }

  // --- Organização ---

  @Get('opportunities/:id/applications')
  @Can(ApplicationPolicy, 'review')
  listForOpportunity(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
  ) {
    return this.applications.listForOpportunity(user, id);
  }

  @Post('applications/:id/confirm')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
  ) {
    return this.applications.confirm(user, id);
  }

  @Post('applications/:id/reject')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
  ) {
    return this.applications.reject(user, id);
  }

  /** Marca a participação como concluída e regista as horas de voluntariado. */
  @Post('applications/:id/complete')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
    @Body({ schema: completeSchema }) body: CompleteRequest,
  ) {
    return this.applications.complete(user, id, body.hours);
  }
}

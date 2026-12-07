import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { OpportunityIdPipe } from '../common/id.pipes';
import { queryParam } from '../common/schemas';
import type { AuthUser } from '../users/user.types';
import {
  createOpportunitySchema,
  listOpportunitiesQuerySchema,
  updateOpportunitySchema,
  type CreateOpportunityRequest,
  type ListOpportunitiesQuery,
  type UpdateOpportunityRequest,
} from './opportunities.schemas';
import { OpportunitiesService } from './opportunities.service';
import { OpportunityPolicy } from './opportunity.policy';

const recommendationsQuerySchema = z.object({
  limit: queryParam(z.coerce.number().int().min(1).max(20).default(3)),
});

// Caminhos completos em cada rota: /opportunities, /facets (como o frontend já chama) e /me/...
// No Express a ordem conta: as rotas fixas vêm antes de `opportunities/:id`.
@ApiTags('opportunities')
@Controller()
export class OpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get('opportunities')
  @Public()
  list(
    @Query({ schema: listOpportunitiesQuerySchema })
    query: ListOpportunitiesQuery,
  ) {
    return this.opportunities.list(query);
  }

  @Get('facets')
  @Public()
  facets() {
    return this.opportunities.facets();
  }

  @Get('me/opportunities')
  @ApiBearerAuth()
  @Can(OpportunityPolicy, 'manage')
  listManaged(@CurrentUser() user: AuthUser) {
    return this.opportunities.listManaged(user);
  }

  @Get('me/recommendations')
  @ApiBearerAuth()
  @Can.Anyone()
  recommendations(
    @CurrentUser() user: AuthUser,
    @Query({ schema: recommendationsQuerySchema })
    query: z.infer<typeof recommendationsQuerySchema>,
  ) {
    return this.opportunities.recommendedFor(user, query.limit);
  }

  @Get('opportunities/:id')
  @Public()
  findOne(@Param('id', OpportunityIdPipe) id: string) {
    return this.opportunities.findOne(id);
  }

  @Post('opportunities')
  @ApiBearerAuth()
  @Can(OpportunityPolicy, 'manage')
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createOpportunitySchema }) body: CreateOpportunityRequest,
  ) {
    return this.opportunities.create(user, body);
  }

  @Patch('opportunities/:id')
  @ApiBearerAuth()
  @Can(OpportunityPolicy, 'manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
    @Body({ schema: updateOpportunitySchema }) body: UpdateOpportunityRequest,
  ) {
    return this.opportunities.update(user, id, body);
  }

  @Delete('opportunities/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @Can(OpportunityPolicy, 'manage')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
  ) {
    await this.opportunities.remove(user, id);
  }
}

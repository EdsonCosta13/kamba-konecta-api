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
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { OPPORTUNITY_NOT_FOUND, OpportunityIdPipe } from '../common/id.pipes';
import {
  ApiErrorResponse,
  ApiInvalidBody,
  ApiInvalidQuery,
  ApiOpportunityId,
  ApiRateLimited,
  ApiRole,
  ApiSession,
} from '../common/openapi';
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
import {
  facetsSchema,
  managedOpportunitySchema,
  opportunitySchema,
} from './opportunity.response';
import { OpportunityPolicy } from './opportunity.policy';

const recommendationsQuerySchema = z.object({
  limit: queryParam(z.coerce.number().int().min(1).max(20).default(3)).meta({
    description: 'Quantas devolver, de 1 a 20. Por omissão, 3.',
    example: 3,
  }),
});

// Caminhos completos em cada rota: /opportunities, /facets (como o frontend já chama) e /me/...
// No Express a ordem conta: as rotas fixas vêm antes de `opportunities/:id`.
@ApiTags('opportunities')
@ApiRateLimited()
@Controller()
export class OpportunitiesController {
  constructor(private readonly opportunities: OpportunitiesService) {}

  @Get('opportunities')
  @Public()
  @ApiOperation({
    summary: 'Pesquisar oportunidades',
    description:
      'Por omissão, só as que ainda vão acontecer (RN-24), da data mais próxima para a mais distante. Os filtros combinam-se.',
  })
  @ApiOkResponse({
    description: 'As oportunidades, por data',
    standardSchema: z.array(opportunitySchema),
  })
  @ApiInvalidQuery(
    'month: Mês inválido: usa AAAA-MM',
    'limit: Demasiado grande: esperava que o número fosse <= 100',
  )
  list(
    @Query({ schema: listOpportunitiesQuerySchema })
    query: ListOpportunitiesQuery,
  ) {
    return this.opportunities.list(query);
  }

  @Get('facets')
  @Public()
  @ApiOperation({
    summary: 'Contagens para os filtros',
    description:
      'Quantas oportunidades futuras há por província, causa e mês: os números da barra de pesquisa e do mosaico de meses.',
  })
  @ApiOkResponse({ standardSchema: facetsSchema })
  facets() {
    return this.opportunities.facets();
  }

  @Get('me/opportunities')
  @Can(OpportunityPolicy, 'manage')
  @ApiSession()
  @ApiRole('organização')
  @ApiOperation({
    summary: 'As oportunidades da minha organização',
    description:
      'Todas, passadas incluídas, da data mais distante para a mais próxima, com quantas candidaturas há em cada estado.',
  })
  @ApiOkResponse({ standardSchema: z.array(managedOpportunitySchema) })
  listManaged(@CurrentUser() user: AuthUser) {
    return this.opportunities.listManaged(user);
  }

  @Get('me/recommendations')
  @Can.Anyone()
  @ApiSession()
  @ApiOperation({
    summary: 'Oportunidades recomendadas',
    description:
      'Futuras, com vagas e sem candidatura activa da conta: primeiro as das causas em que a conta já participou, depois as mais próximas.',
  })
  @ApiOkResponse({ standardSchema: z.array(opportunitySchema) })
  @ApiInvalidQuery('limit: Demasiado grande: esperava que o número fosse <= 20')
  recommendations(
    @CurrentUser() user: AuthUser,
    @Query({ schema: recommendationsQuerySchema })
    query: z.infer<typeof recommendationsQuerySchema>,
  ) {
    return this.opportunities.recommendedFor(user, query.limit);
  }

  @Get('opportunities/:id')
  @Public()
  @ApiOpportunityId()
  @ApiOperation({
    summary: 'Uma oportunidade',
    description: 'Também as que já decorreram.',
  })
  @ApiOkResponse({ standardSchema: opportunitySchema })
  @ApiErrorResponse(404, 'A oportunidade não existe', OPPORTUNITY_NOT_FOUND)
  findOne(@Param('id', OpportunityIdPipe) id: string) {
    return this.opportunities.findOne(id);
  }

  @Post('opportunities')
  @Can(OpportunityPolicy, 'manage')
  @ApiSession()
  @ApiRole('organização')
  @ApiOperation({
    summary: 'Publicar uma oportunidade',
    description:
      'Em nome da organização da conta (RN-20). O `id` sai do título (minúsculas, sem acentos); se já existir, leva um sufixo aleatório.',
  })
  @ApiCreatedResponse({
    description: 'A oportunidade publicada',
    standardSchema: opportunitySchema,
  })
  @ApiInvalidBody(
    'title: Campo obrigatório',
    'date: A data não pode ser anterior a hoje',
    'spots: Demasiado pequeno: esperava que o número fosse >= 1',
  )
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createOpportunitySchema }) body: CreateOpportunityRequest,
  ) {
    return this.opportunities.create(user, body);
  }

  @Patch('opportunities/:id')
  @Can(OpportunityPolicy, 'manage')
  @ApiSession()
  @ApiRole('organização')
  @ApiOpportunityId()
  @ApiOperation({
    summary: 'Editar uma oportunidade',
    description:
      'Só da organização da conta. Muda só os campos enviados; o `id` não muda.',
  })
  @ApiOkResponse({
    description: 'A oportunidade editada',
    standardSchema: opportunitySchema,
  })
  @ApiInvalidBody('Nada para alterar')
  @ApiErrorResponse(
    404,
    'A oportunidade não existe, ou é de outra organização',
    OPPORTUNITY_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'As vagas novas são menos do que as já ocupadas',
    'Não podes reduzir as vagas para menos de 41: já estão ocupadas por voluntários',
  )
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
    @Body({ schema: updateOpportunitySchema }) body: UpdateOpportunityRequest,
  ) {
    return this.opportunities.update(user, id, body);
  }

  @Delete('opportunities/:id')
  @HttpCode(204)
  @Can(OpportunityPolicy, 'manage')
  @ApiSession()
  @ApiRole('organização')
  @ApiOpportunityId()
  @ApiOperation({
    summary: 'Apagar uma oportunidade',
    description:
      'Só da organização da conta e sem voluntários inscritos (RN-25). As candidaturas canceladas e recusadas vão com ela.',
  })
  @ApiNoContentResponse({ description: 'Apagada' })
  @ApiErrorResponse(
    404,
    'A oportunidade não existe, ou é de outra organização',
    OPPORTUNITY_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'A oportunidade tem voluntários inscritos',
    'Esta oportunidade tem voluntários inscritos: recusa as candidaturas ou espera que sejam canceladas antes de a apagar',
  )
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
  ) {
    await this.opportunities.remove(user, id);
  }
}

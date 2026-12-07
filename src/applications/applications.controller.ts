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
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import {
  APPLICATION_NOT_FOUND,
  ApplicationIdPipe,
  OPPORTUNITY_NOT_FOUND,
  OpportunityIdPipe,
} from '../common/id.pipes';
import {
  ApiApplicationId,
  ApiErrorResponse,
  ApiInvalidBody,
  ApiInvalidQuery,
  ApiOpportunityId,
  ApiRateLimited,
  ApiRole,
  ApiSession,
} from '../common/openapi';
import type { AuthUser } from '../users/user.types';
import { ApplicationPolicy } from './application.policy';
import {
  myApplicationSchema,
  receivedApplicationSchema,
} from './application.response';
import {
  applySchema,
  completeSchema,
  myApplicationsQuerySchema,
  type ApplyRequest,
  type CompleteRequest,
  type MyApplicationsQuery,
} from './applications.schemas';
import { ApplicationsService } from './applications.service';

const APPLICATION_NOT_FOUND_DESCRIPTION =
  'A candidatura não existe, ou não é da conta';

@ApiTags('applications')
@ApiSession()
@ApiRateLimited()
@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  // --- Voluntário ---

  /** "Quero participar": ocupa uma vaga; 409 com as vagas esgotadas ou já candidato. */
  @Post('applications')
  @Can(ApplicationPolicy, 'volunteer')
  @ApiRole('voluntário')
  @ApiOperation({
    summary: 'Candidatar-me a uma oportunidade',
    description:
      '"Quero participar": cria uma candidatura `pendente` e ocupa uma vaga. Com vários pedidos ao mesmo tempo pela última vaga, só um a consegue.',
  })
  @ApiCreatedResponse({
    description: 'A candidatura, pendente',
    standardSchema: myApplicationSchema,
  })
  @ApiInvalidBody(
    'message: Demasiado grande: esperava que o texto tivesse <= 500 caracteres',
  )
  @ApiErrorResponse(404, 'A oportunidade não existe', OPPORTUNITY_NOT_FOUND)
  @ApiErrorResponse(
    409,
    'Não há vagas, a oportunidade já decorreu, ou a conta já tem uma candidatura não cancelada a ela',
    'Vagas esgotadas',
    'Esta oportunidade já decorreu',
    'Já te candidataste a esta oportunidade',
  )
  apply(
    @CurrentUser() user: AuthUser,
    @Body({ schema: applySchema }) body: ApplyRequest,
  ) {
    return this.applications.apply(user, body);
  }

  @Get('me/applications')
  @Can(ApplicationPolicy, 'volunteer')
  @ApiRole('voluntário')
  @ApiOperation({
    summary: 'As minhas candidaturas',
    description:
      'Pela data da oportunidade, da mais próxima para a mais distante. As "Próximas actividades" do painel são `?status=pendente,confirmada&upcoming=true`.',
  })
  @ApiOkResponse({ standardSchema: z.array(myApplicationSchema) })
  @ApiInvalidQuery(
    'status: Opção inválida: esperava uma das seguintes opções: "pendente"|"confirmada"|"recusada"|"cancelada"|"concluida"',
  )
  listMine(
    @CurrentUser() user: AuthUser,
    @Query({ schema: myApplicationsQuerySchema }) query: MyApplicationsQuery,
  ) {
    return this.applications.listMine(user, query);
  }

  @Post('applications/:id/cancel')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'volunteer')
  @ApiRole('voluntário')
  @ApiApplicationId()
  @ApiOperation({
    summary: 'Cancelar uma candidatura minha',
    description:
      'Uma pendente ou confirmada. Liberta a vaga, e o voluntário pode candidatar-se outra vez.',
  })
  @ApiOkResponse({
    description: 'A candidatura, cancelada',
    standardSchema: myApplicationSchema,
  })
  @ApiErrorResponse(
    404,
    APPLICATION_NOT_FOUND_DESCRIPTION,
    APPLICATION_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'A candidatura já não está pendente nem confirmada',
    'Não é possível cancelar: a candidatura está concluída',
  )
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
  ) {
    return this.applications.cancel(user, id);
  }

  // --- Organização ---

  @Get('opportunities/:id/applications')
  @Can(ApplicationPolicy, 'review')
  @ApiRole('organização')
  @ApiOpportunityId()
  @ApiOperation({
    summary: 'As candidaturas recebidas por uma oportunidade',
    description:
      'Só numa oportunidade da organização da conta. Por ordem de chegada, com o nome, o email e a mensagem de cada voluntário (RN-43).',
  })
  @ApiOkResponse({ standardSchema: z.array(receivedApplicationSchema) })
  @ApiErrorResponse(
    404,
    'A oportunidade não existe, ou é de outra organização',
    OPPORTUNITY_NOT_FOUND,
  )
  listForOpportunity(
    @CurrentUser() user: AuthUser,
    @Param('id', OpportunityIdPipe) id: string,
  ) {
    return this.applications.listForOpportunity(user, id);
  }

  @Post('applications/:id/confirm')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  @ApiRole('organização')
  @ApiApplicationId()
  @ApiOperation({
    summary: 'Confirmar uma candidatura',
    description: 'Uma pendente, numa oportunidade da organização da conta.',
  })
  @ApiOkResponse({
    description: 'A candidatura, confirmada',
    standardSchema: receivedApplicationSchema,
  })
  @ApiErrorResponse(
    404,
    APPLICATION_NOT_FOUND_DESCRIPTION,
    APPLICATION_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'A candidatura não está pendente',
    'Não é possível confirmar: a candidatura está cancelada',
  )
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
  ) {
    return this.applications.confirm(user, id);
  }

  @Post('applications/:id/reject')
  @HttpCode(200)
  @Can(ApplicationPolicy, 'review')
  @ApiRole('organização')
  @ApiApplicationId()
  @ApiOperation({
    summary: 'Recusar uma candidatura',
    description:
      'Uma pendente ou confirmada, numa oportunidade da organização da conta. Liberta a vaga; o voluntário não se pode candidatar outra vez a esta oportunidade.',
  })
  @ApiOkResponse({
    description: 'A candidatura, recusada',
    standardSchema: receivedApplicationSchema,
  })
  @ApiErrorResponse(
    404,
    APPLICATION_NOT_FOUND_DESCRIPTION,
    APPLICATION_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'A candidatura já não está pendente nem confirmada',
    'Não é possível recusar: a candidatura está concluída',
  )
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
  @ApiRole('organização')
  @ApiApplicationId()
  @ApiOperation({
    summary: 'Concluir uma participação',
    description:
      'Uma confirmada, numa oportunidade da organização da conta: regista as horas de voluntariado. Numa oportunidade pontual, só a partir do dia da actividade.',
  })
  @ApiOkResponse({
    description: 'A candidatura, concluída e com as horas',
    standardSchema: receivedApplicationSchema,
  })
  @ApiInvalidBody('hours: Demasiado pequeno: esperava que o número fosse >= 1')
  @ApiErrorResponse(
    404,
    APPLICATION_NOT_FOUND_DESCRIPTION,
    APPLICATION_NOT_FOUND,
  )
  @ApiErrorResponse(
    409,
    'A candidatura não está confirmada, ou a actividade ainda não aconteceu',
    'Não é possível concluir: a candidatura está pendente',
    'Só podes concluir a participação a partir do dia da actividade',
  )
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ApplicationIdPipe) id: string,
    @Body({ schema: completeSchema }) body: CompleteRequest,
  ) {
    return this.applications.complete(user, id, body.hours);
  }
}

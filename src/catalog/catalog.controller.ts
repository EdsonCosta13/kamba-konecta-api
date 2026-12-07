import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiRateLimited } from '../common/openapi';
import { PROVINCES } from './catalog.constants';
import { categorySchema, provincesSchema } from './catalog.response';
import { CatalogService } from './catalog.service';

@ApiTags('catalog')
@ApiRateLimited()
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** As causas, pela ordem de apresentação. */
  @Get('categories')
  @ApiOperation({
    summary: 'As causas',
    description: 'As 6 causas, pela ordem em que o site as mostra.',
  })
  @ApiOkResponse({ standardSchema: z.array(categorySchema) })
  categories() {
    return this.catalog.categories();
  }

  /** As 21 províncias de Angola. */
  @Get('provinces')
  @ApiOperation({ summary: 'As províncias' })
  @ApiOkResponse({ standardSchema: provincesSchema })
  provinces() {
    return PROVINCES;
  }
}

import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiTags } from '@nestjs/swagger';
import { PROVINCES } from './catalog.constants';
import { CatalogService } from './catalog.service';

@ApiTags('catalog')
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** As causas, pela ordem de apresentação. */
  @Get('categories')
  categories() {
    return this.catalog.categories();
  }

  /** As 21 províncias de Angola. */
  @Get('provinces')
  provinces() {
    return PROVINCES;
  }
}

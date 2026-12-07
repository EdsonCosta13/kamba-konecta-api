import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { CategorySlug } from './catalog.constants';
import type { CategoryResponse } from './catalog.response';
import { CategoryEntity } from './category.entity';

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(CategoryEntity)
    private readonly repository: Repository<CategoryEntity>,
  ) {}

  async categories(): Promise<CategoryResponse[]> {
    const rows = await this.repository.find({ order: { position: 'ASC' } });
    return rows.map(({ slug, label, description, icon }) => ({
      slug: slug as CategorySlug,
      label,
      description,
      icon,
    }));
  }
}

import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Causa de uma oportunidade. Dados de referência: criados pela migração inicial. */
@Entity('categories')
export class CategoryEntity {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  slug: string;

  @Column({ type: 'varchar', length: 60 })
  label: string;

  @Column({ type: 'varchar', length: 200 })
  description: string;

  /** Nome do ícone no frontend (`<AppIcon name>`). */
  @Column({ type: 'varchar', length: 32 })
  icon: string;

  /** Ordem de apresentação. */
  @Column({ type: 'smallint', default: 0 })
  position: number;
}

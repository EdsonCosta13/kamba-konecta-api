import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { COMMITMENTS, type Commitment } from '../catalog/catalog.constants';
import { CategoryEntity } from '../catalog/category.entity';
import { OrganizationEntity } from '../organizations/organization.entity';

@Entity('opportunities')
@Check(
  'CHK_opportunities_spots',
  '"spots" > 0 AND "spots_taken" >= 0 AND "spots_taken" <= "spots"',
)
@Index('IDX_opportunities_date', ['date'])
@Index('IDX_opportunities_organization', ['organizationId', 'date'])
export class OpportunityEntity {
  /** Slug legível, usado nos URLs do site (`/oportunidades/limpeza-ilha-de-luanda`). */
  @PrimaryColumn({ type: 'varchar', length: 120 })
  id: string;

  @Column({ type: 'varchar', length: 140 })
  title: string;

  @Column({ type: 'varchar', length: 280 })
  summary: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ name: 'category_slug', type: 'varchar', length: 32 })
  categorySlug: string;

  @ManyToOne(() => CategoryEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_slug' })
  category?: CategoryEntity;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization?: OrganizationEntity;

  @Column({ type: 'varchar', length: 40 })
  province: string;

  @Column({ type: 'varchar', length: 80 })
  municipality: string;

  /** AAAA-MM-DD: o dia da acção, ou o primeiro dia de uma oportunidade recorrente. */
  @Column({ type: 'date' })
  date: string;

  /** Texto livre: "07:30 – 11:30", "09:00 – 12:00 · aos sábados". */
  @Column({ type: 'varchar', length: 120 })
  schedule: string;

  @Column({
    type: 'enum',
    enum: COMMITMENTS,
    enumName: 'opportunity_commitment',
  })
  commitment: Commitment;

  @Column({ type: 'integer' })
  spots: number;

  /** Vagas ocupadas: mantido pelas candidaturas, sempre com UPDATEs condicionais. */
  @Column({ name: 'spots_taken', type: 'integer', default: 0 })
  spotsTaken: number;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  requirements: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

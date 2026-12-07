import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '../catalog/catalog.constants';
import { OpportunityEntity } from '../opportunities/opportunity.entity';
import { UserEntity } from '../users/user.entity';

@Entity('applications')
// Uma candidatura activa por pessoa e oportunidade; depois de cancelar, pode voltar a candidatar-se
@Index('UQ_applications_active', ['opportunityId', 'userId'], {
  unique: true,
  where: `"status" <> 'cancelada'`,
})
@Index('IDX_applications_user', ['userId', 'createdAt'])
// As candidaturas recebidas por oportunidade e as contagens por estado
@Index('IDX_applications_opportunity', ['opportunityId', 'status'])
// Horas (1 a 1000) e data de conclusão existem só, e sempre, nas concluídas
@Check(
  'CHK_applications_completion',
  `("status" = 'concluida' AND "hours" BETWEEN 1 AND 1000 AND "completed_at" IS NOT NULL) OR ("status" <> 'concluida' AND "hours" IS NULL AND "completed_at" IS NULL)`,
)
export class ApplicationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'opportunity_id', type: 'varchar', length: 120 })
  opportunityId: string;

  @ManyToOne(() => OpportunityEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'opportunity_id' })
  opportunity?: OpportunityEntity;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: UserEntity;

  @Column({
    type: 'enum',
    enum: APPLICATION_STATUSES,
    enumName: 'application_status',
    default: 'pendente',
  })
  status: ApplicationStatus;

  /** Mensagem opcional do voluntário para a organização. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  message: string | null;

  /** Horas de voluntariado, registadas pela organização ao concluir. */
  @Column({ type: 'integer', nullable: true })
  hours: number | null;

  /** Quando a organização a marcou como concluída: as horas "deste mês" do painel contam daqui. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

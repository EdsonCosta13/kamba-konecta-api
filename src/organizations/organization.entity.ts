import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity';


@Entity('organizations')
@Check('CHK_organizations_initials', `"initials" ~ '^[A-Z]{1,3}$'`)
export class OrganizationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  /** 1 a 3 letras maiúsculas para o avatar ("ML" para Mar Limpo Angola). */
  @Column({ type: 'varchar', length: 3 })
  initials: string;

  // Única: a relação um-para-um cria a restrição (uma conta gere no máximo uma organização)
  @Column({ name: 'owner_id', type: 'uuid', nullable: true })
  ownerId: string | null;

  @OneToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'owner_id' })
  owner?: UserEntity;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

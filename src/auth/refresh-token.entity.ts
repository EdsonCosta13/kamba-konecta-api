import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Tabelas do armazenamento de refresh tokens (ver TypeOrmRefreshTokenStore).
// Sem chave estrangeira para `users`: o pacote de autenticação trata o utilizador como um id opaco.

@Entity('refresh_tokens')
@Index('IDX_refresh_tokens_family', ['familyId'])
@Index('IDX_refresh_tokens_user', ['userId'])
@Index('IDX_refresh_tokens_family_expires', ['familyExpiresAt'])
export class RefreshTokenEntity {
  /** SHA-256 do token: o token em claro nunca é guardado. */
  @PrimaryColumn({ type: 'varchar', length: 128 })
  id: string;

  @Column({ name: 'family_id', type: 'varchar', length: 128 })
  familyId: string;

  @Column({ name: 'user_id', type: 'varchar', length: 128 })
  userId: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'family_expires_at', type: 'timestamptz' })
  familyExpiresAt: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  claims: Record<string, unknown> | null;
}

/** Famílias revogadas: cobre também os tokens da família guardados depois da revogação. */
@Entity('refresh_token_revoked_families')
@Index('IDX_refresh_token_revoked_families_session', ['sessionId'])
export class RevokedTokenFamilyEntity {
  @PrimaryColumn({ name: 'family_id', type: 'varchar', length: 128 })
  familyId: string;

  /**
   * O `sid` dos access tokens dessa sessão (claim posto no login). Com ele, um access token
   * deixa de valer logo que a sessão termina, sem esperar os 15 minutos (RN-07, RN-08).
   */
  @Column({ name: 'session_id', type: 'varchar', length: 64, nullable: true })
  sessionId: string | null;

  @Column({ name: 'revoked_at', type: 'timestamptz' })
  revokedAt: Date;

  /** Quando a família expiraria de qualquer forma: a partir daí, a linha pode ser apagada. */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;
}

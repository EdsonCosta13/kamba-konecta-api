import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import {
  DataSource,
  IsNull,
  LessThan,
  type QueryDeepPartialEntity,
} from 'typeorm';
import {
  RefreshTokenEntity,
  RevokedTokenFamilyEntity,
} from './refresh-token.entity';

/**
 * Refresh tokens no PostgreSQL, em vez da memória do processo: sobrevivem a reinícios e
 * servem várias instâncias. As regras são as do contrato do pacote (ver o teste):
 * - `markRefreshTokenUsed()` é um único UPDATE condicional: de dois pedidos com o mesmo
 *   token, só um ganha; o outro é uma reutilização e revoga a família;
 * - a revogação de uma família vale também para tokens dela guardados depois.
 */
@Injectable()
export class TypeOrmRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  private get tokens() {
    return this.dataSource.getRepository(RefreshTokenEntity);
  }

  private get revokedFamilies() {
    return this.dataSource.getRepository(RevokedTokenFamilyEntity);
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.tokens.findOneBy({ id });
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      // Campos opcionais: undefined, nunca null
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    const row: RefreshTokenEntity = {
      id: record.id,
      familyId: record.familyId,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      familyExpiresAt: record.familyExpiresAt,
      usedAt: record.usedAt ?? null,
      claims: record.claims ?? null,
    };
    // jsonb: o tipo de `insert()` não aceita Record<string, unknown> directamente
    await this.tokens.insert(row as QueryDeepPartialEntity<RefreshTokenEntity>);
    // Limpeza: famílias que já passaram do prazo absoluto não voltam a servir. "Agora" é o
    // createdAt do registo, no relógio do TokenService (que os testes fixam), não o do sistema.
    const now = record.createdAt;
    await this.tokens.delete({ familyExpiresAt: LessThan(now) });
    await this.revokedFamilies.delete({ expiresAt: LessThan(now) });
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.tokens.update(
      { id, usedAt: IsNull() },
      { usedAt: at },
    );
    return result.affected === 1;
  }

  // Um agregado sem GROUP BY devolve sempre uma linha: a família fica revogada mesmo que ainda
  // não tenha tokens guardados. O `sid` vem dos claims dos tokens dela (ver AuthService).
  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO refresh_token_revoked_families (family_id, session_id, revoked_at, expires_at)
       SELECT $1::varchar, max(claims->>'sid'), now(), max(family_expires_at)
         FROM refresh_tokens WHERE family_id = $1::varchar
       ON CONFLICT (family_id) DO NOTHING`,
      [familyId],
    );
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return this.revokedFamilies.existsBy({ familyId });
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO refresh_token_revoked_families (family_id, session_id, revoked_at, expires_at)
       SELECT family_id, max(claims->>'sid'), now(), max(family_expires_at)
         FROM refresh_tokens WHERE user_id = $1 GROUP BY family_id
       ON CONFLICT (family_id) DO NOTHING`,
      [userId],
    );
  }

  /** A sessão (o `sid` dos access tokens) terminou: logout ou refresh token reutilizado. */
  async isSessionRevoked(sessionId: string): Promise<boolean> {
    return this.revokedFamilies.existsBy({ sessionId });
  }
}

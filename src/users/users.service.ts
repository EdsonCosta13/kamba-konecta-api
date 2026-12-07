import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { UserRole } from '../catalog/catalog.constants';
import { UUID_PATTERN } from '../common/schemas';
import { isUniqueViolation } from '../database/pg-errors';
import { OrganizationEntity } from '../organizations/organization.entity';
import { UserEntity } from './user.entity';
import type { AuthUser, UserResponse } from './user.types';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  termsAcceptedAt: Date;
  /** Para contas `organizacao`: a organização criada com a conta. */
  organization?: { name: string; initials: string };
}

// Linha de users + a organização que a conta gere (LEFT JOIN)
interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  password_hash: string;
  created_at: Date;
  organization_id: string | null;
  organization_name: string | null;
  organization_initials: string | null;
}

/**
 * Contas de utilizador. O hash da palavra-passe só sai daqui por `findCredentials()`,
 * para o AuthService o verificar: tudo o resto recebe um AuthUser ou um UserResponse.
 */
@Injectable()
export class UsersService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Cria a conta e, para organizações, a organização, numa só transacção. 409 se o email já existe. */
  async create(data: NewUser): Promise<AuthUser> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const user = await manager.getRepository(UserEntity).save(
          manager.getRepository(UserEntity).create({
            name: data.name,
            email: data.email.toLowerCase(),
            passwordHash: data.passwordHash,
            role: data.role,
            termsAcceptedAt: data.termsAcceptedAt,
          }),
        );
        let organizationId: string | null = null;
        if (data.organization) {
          const organization = await manager
            .getRepository(OrganizationEntity)
            .save(
              manager
                .getRepository(OrganizationEntity)
                .create({ ...data.organization, ownerId: user.id }),
            );
          organizationId = organization.id;
        }
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          organizationId,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException('Já existe uma conta com este email');
      throw error;
    }
  }

  async findAuthUser(id: string): Promise<AuthUser | null> {
    if (!UUID_PATTERN.test(id)) return null;
    const row = await this.select('u.id = $1', [id]);
    return row ? toAuthUser(row) : null;
  }

  async findProfile(id: string): Promise<UserResponse | null> {
    if (!UUID_PATTERN.test(id)) return null;
    const row = await this.select('u.id = $1', [id]);
    return row ? toUserResponse(row) : null;
  }

  /** O utilizador e o hash, para verificar a palavra-passe no início de sessão. */
  async findCredentials(
    email: string,
  ): Promise<{ user: AuthUser; passwordHash: string } | null> {
    const row = await this.select('u.email = $1', [email.toLowerCase()]);
    return row
      ? { user: toAuthUser(row), passwordHash: row.password_hash }
      : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.dataSource
      .getRepository(UserEntity)
      .update({ id }, { passwordHash });
  }

  private async select(
    where: string,
    params: unknown[],
  ): Promise<UserRow | undefined> {
    const rows: UserRow[] = await this.dataSource.query(
      `SELECT u.id, u.name, u.email, u.role, u.password_hash, u.created_at,
              o.id AS organization_id, o.name AS organization_name, o.initials AS organization_initials
         FROM users u
         LEFT JOIN organizations o ON o.owner_id = u.id
        WHERE ${where}
        LIMIT 1`,
      params,
    );
    return rows[0];
  }
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    organizationId: row.organization_id,
  };
}

function toUserResponse(row: UserRow): UserResponse {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    organization: row.organization_id
      ? {
          id: row.organization_id,
          name: row.organization_name!,
          initials: row.organization_initials!,
        }
      : null,
    createdAt: row.created_at.toISOString(),
  };
}

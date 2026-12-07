import { MigrationInterface, QueryRunner } from 'typeorm';

// Esquema inicial, gerado a partir das entidades (npm run migration:generate) e completado à mão:
// - a extensão unaccent, para a pesquisa ignorar acentos ("saude" encontra "Saúde");
// - as seis causas, dados de referência de que as oportunidades dependem.
const CATEGORIES = [
  ['educacao', 'Educação', 'Explicações, alfabetização e mentoria.', 'book', 1],
  [
    'saude',
    'Saúde',
    'Campanhas de prevenção e apoio a centros de saúde.',
    'activity',
    2,
  ],
  ['ambiente', 'Ambiente', 'Limpezas, reflorestação e reciclagem.', 'leaf', 3],
  [
    'inclusao',
    'Inclusão social',
    'Apoio a idosos, crianças e pessoas com deficiência.',
    'smile',
    4,
  ],
  [
    'cultura',
    'Cultura e desporto',
    'Oficinas, eventos culturais e desporto comunitário.',
    'music',
    5,
  ],
  [
    'comunidade',
    'Apoio comunitário',
    'Recolha de bens, reabilitação e logística.',
    'home',
    6,
  ],
] as const;

export class InitialSchema1796572196007 implements MigrationInterface {
  name = 'InitialSchema1796572196007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS unaccent`);
    await queryRunner.query(
      `CREATE TABLE "categories" ("slug" character varying(32) NOT NULL, "label" character varying(60) NOT NULL, "description" character varying(200) NOT NULL, "icon" character varying(32) NOT NULL, "position" smallint NOT NULL DEFAULT '0', CONSTRAINT "PK_420d9f679d41281f282f5bc7d09" PRIMARY KEY ("slug"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_role" AS ENUM('voluntario', 'organizacao')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(120) NOT NULL, "email" character varying(254) NOT NULL, "password_hash" character varying(255) NOT NULL, "role" "public"."user_role" NOT NULL, "terms_accepted_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "CHK_users_email_lowercase" CHECK ("email" = lower("email")), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "organizations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(120) NOT NULL, "initials" character varying(3) NOT NULL, "owner_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_e08c0b40ce104f44edf060126f" UNIQUE ("owner_id"), CONSTRAINT "CHK_organizations_initials" CHECK ("initials" ~ '^[A-Z]{1,3}$'), CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."opportunity_commitment" AS ENUM('pontual', 'recorrente')`,
    );
    await queryRunner.query(
      `CREATE TABLE "opportunities" ("id" character varying(120) NOT NULL, "title" character varying(140) NOT NULL, "summary" character varying(280) NOT NULL, "description" text NOT NULL, "category_slug" character varying(32) NOT NULL, "organization_id" uuid NOT NULL, "province" character varying(40) NOT NULL, "municipality" character varying(80) NOT NULL, "date" date NOT NULL, "schedule" character varying(120) NOT NULL, "commitment" "public"."opportunity_commitment" NOT NULL, "spots" integer NOT NULL, "spots_taken" integer NOT NULL DEFAULT '0', "requirements" text array NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_opportunities_spots" CHECK ("spots" > 0 AND "spots_taken" >= 0 AND "spots_taken" <= "spots"), CONSTRAINT "PK_4bd9cd12ddc0ff48a5a97ddebce" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_opportunities_organization" ON "opportunities"  ("organization_id", "date") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_opportunities_date" ON "opportunities"  ("date") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."application_status" AS ENUM('pendente', 'confirmada', 'recusada', 'cancelada', 'concluida')`,
    );
    await queryRunner.query(
      `CREATE TABLE "applications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "opportunity_id" character varying(120) NOT NULL, "user_id" uuid NOT NULL, "status" "public"."application_status" NOT NULL DEFAULT 'pendente', "message" character varying(500), "hours" integer, "completed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_applications_completion" CHECK (("status" = 'concluida' AND "hours" BETWEEN 1 AND 1000 AND "completed_at" IS NOT NULL) OR ("status" <> 'concluida' AND "hours" IS NULL AND "completed_at" IS NULL)), CONSTRAINT "PK_938c0a27255637bde919591888f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_applications_user" ON "applications"  ("user_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_applications_opportunity" ON "applications"  ("opportunity_id", "status") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_applications_active" ON "applications"  ("opportunity_id", "user_id") WHERE "status" <> 'cancelada'`,
    );
    await queryRunner.query(
      `CREATE TABLE "refresh_tokens" ("id" character varying(128) NOT NULL, "family_id" character varying(128) NOT NULL, "user_id" character varying(128) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "family_expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "used_at" TIMESTAMP WITH TIME ZONE, "claims" jsonb, CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_tokens_family_expires" ON "refresh_tokens"  ("family_expires_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_tokens_user" ON "refresh_tokens"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_tokens_family" ON "refresh_tokens"  ("family_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "refresh_token_revoked_families" ("family_id" character varying(128) NOT NULL, "session_id" character varying(64), "revoked_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_da1636912329cc19baa8307ecdb" PRIMARY KEY ("family_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_refresh_token_revoked_families_session" ON "refresh_token_revoked_families"  ("session_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" ADD CONSTRAINT "FK_e08c0b40ce104f44edf060126fe" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" ADD CONSTRAINT "FK_063f56d475e99f1c2bf12c10ba6" FOREIGN KEY ("category_slug") REFERENCES "categories"("slug") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" ADD CONSTRAINT "FK_bd0c6dbc38bfbc1e441e20b666c" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "FK_70ea0fea3f4ca26cbc2cfa21a8d" FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "FK_9e7594d5b474d9cbebba15c1ae7" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    for (const category of CATEGORIES) {
      await queryRunner.query(
        `INSERT INTO "categories" ("slug", "label", "description", "icon", "position") VALUES ($1, $2, $3, $4, $5)`,
        [...category],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_9e7594d5b474d9cbebba15c1ae7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_70ea0fea3f4ca26cbc2cfa21a8d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" DROP CONSTRAINT "FK_bd0c6dbc38bfbc1e441e20b666c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" DROP CONSTRAINT "FK_063f56d475e99f1c2bf12c10ba6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" DROP CONSTRAINT "FK_e08c0b40ce104f44edf060126fe"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_refresh_token_revoked_families_session"`,
    );
    await queryRunner.query(`DROP TABLE "refresh_token_revoked_families"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_refresh_tokens_family"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_refresh_tokens_user"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_refresh_tokens_family_expires"`,
    );
    await queryRunner.query(`DROP TABLE "refresh_tokens"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_applications_active"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_applications_opportunity"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_applications_user"`);
    await queryRunner.query(`DROP TABLE "applications"`);
    await queryRunner.query(`DROP TYPE "public"."application_status"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_opportunities_date"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_opportunities_organization"`,
    );
    await queryRunner.query(`DROP TABLE "opportunities"`);
    await queryRunner.query(`DROP TYPE "public"."opportunity_commitment"`);
    await queryRunner.query(`DROP TABLE "organizations"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."user_role"`);
    await queryRunner.query(`DROP TABLE "categories"`);
  }
}

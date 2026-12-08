import { MigrationInterface, QueryRunner } from 'typeorm';

// O id das oportunidades passa de slug (varchar) a UUID, como as outras tabelas. As que já
// existem recebem um UUID novo e as candidaturas passam a apontar para ele; a coluna `id`
// fica no mesmo sítio da tabela.
const FOREIGN_KEY = `ALTER TABLE "applications" ADD CONSTRAINT "FK_70ea0fea3f4ca26cbc2cfa21a8d" FOREIGN KEY ("opportunity_id") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE NO ACTION`;

export class OpportunityUuid1796720380914 implements MigrationInterface {
  name = 'OpportunityUuid1796720380914';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_70ea0fea3f4ca26cbc2cfa21a8d"`,
    );
    // gen_random_uuid() é volátil: cada linha recebe o seu
    await queryRunner.query(
      `ALTER TABLE "opportunities" ADD "new_id" uuid NOT NULL DEFAULT gen_random_uuid()`,
    );
    await queryRunner.query(
      `UPDATE "applications" a SET "opportunity_id" = o."new_id"::text FROM "opportunities" o WHERE a."opportunity_id" = o."id"`,
    );
    await queryRunner.query(`UPDATE "opportunities" SET "id" = "new_id"::text`);
    await queryRunner.query(`ALTER TABLE "opportunities" DROP COLUMN "new_id"`);
    await queryRunner.query(
      `ALTER TABLE "opportunities" ALTER COLUMN "id" TYPE uuid USING "id"::uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ALTER COLUMN "opportunity_id" TYPE uuid USING "opportunity_id"::uuid`,
    );
    await queryRunner.query(FOREIGN_KEY);
  }

  // Volta a varchar com o UUID como texto: os slugs antigos não se recuperam
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_70ea0fea3f4ca26cbc2cfa21a8d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ALTER COLUMN "opportunity_id" TYPE character varying(120) USING "opportunity_id"::text`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" ALTER COLUMN "id" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "opportunities" ALTER COLUMN "id" TYPE character varying(120) USING "id"::text`,
    );
    await queryRunner.query(FOREIGN_KEY);
  }
}

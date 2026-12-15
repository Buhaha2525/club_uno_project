import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOtpCodes1734307200000 implements MigrationInterface {
  name = 'CreateOtpCodes1734307200000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "otp_codes" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "telephone" varchar(9) NOT NULL,
        "code_hash" varchar NOT NULL,
        "essais" smallint NOT NULL DEFAULT 0,
        "expire_le" timestamptz NOT NULL,
        "utilise" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`CREATE INDEX "idx_otp_codes_telephone_created" ON "otp_codes" ("telephone", "created_at" DESC)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "otp_codes"`);
  }
}

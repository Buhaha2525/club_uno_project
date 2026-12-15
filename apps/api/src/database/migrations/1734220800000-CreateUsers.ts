import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsers1734220800000 implements MigrationInterface {
  name = 'CreateUsers1734220800000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await q.query(`CREATE TYPE "user_role_enum" AS ENUM ('VENDEUR', 'ADMIN')`);
    await q.query(`CREATE TYPE "user_statut_enum" AS ENUM ('EN_ATTENTE_OTP', 'ACTIF', 'SUSPENDU')`);
    await q.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "prenom" varchar(60) NOT NULL,
        "nom" varchar(60) NOT NULL,
        "telephone" varchar(9) NOT NULL,
        "email" varchar(120),
        "password_hash" varchar NOT NULL,
        "ville" varchar(60) NOT NULL,
        "role" "user_role_enum" NOT NULL DEFAULT 'VENDEUR',
        "statut" "user_statut_enum" NOT NULL DEFAULT 'EN_ATTENTE_OTP',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_users_telephone" UNIQUE ("telephone"),
        CONSTRAINT "ck_users_telephone" CHECK ("telephone" ~ '^(7[05678]|33)[0-9]{7}$')
      )`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "users"`);
    await q.query(`DROP TYPE "user_statut_enum"`);
    await q.query(`DROP TYPE "user_role_enum"`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCategories1734393600000 implements MigrationInterface {
  name = 'CreateCategories1734393600000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "categories" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "nom" varchar(80) NOT NULL,
        "slug" varchar(80) NOT NULL,
        "icone" varchar(40) NOT NULL,
        "ordre" smallint NOT NULL,
        "actif" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_categories_slug" UNIQUE ("slug"),
        CONSTRAINT "ck_categories_slug" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
      )`);
    await q.query(`CREATE INDEX "idx_categories_actif_ordre" ON "categories" ("actif", "ordre")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "categories"`);
  }
}

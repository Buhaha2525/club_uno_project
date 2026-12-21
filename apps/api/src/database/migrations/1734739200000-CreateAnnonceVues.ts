import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Compteur de vues sans doublon (US-19) : dernière vue comptée par annonce et par visiteur (empreinte),
 * pour ne compter qu'une vue par visiteur et par annonce sur 24 h.
 */
export class CreateAnnonceVues1734739200000 implements MigrationInterface {
  name = 'CreateAnnonceVues1734739200000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "annonce_vues" (
        "annonce_id" uuid NOT NULL,
        "visiteur" character(64) NOT NULL,
        "vu_le" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_annonce_vues" PRIMARY KEY ("annonce_id", "visiteur"),
        CONSTRAINT "fk_annonce_vues_annonce" FOREIGN KEY ("annonce_id") REFERENCES "annonces"("id") ON DELETE CASCADE
      )`);
    await q.query(`CREATE INDEX "idx_annonce_vues_vu_le" ON "annonce_vues" ("vu_le")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "annonce_vues"`);
  }
}

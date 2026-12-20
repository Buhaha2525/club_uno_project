import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Référence d'envoi fournie par le navigateur (US-06) : si la réponse de POST /annonces se perd
 * (réseau coupé) et que le vendeur réessaie, l'annonce n'est pas créée deux fois.
 */
export class AddAnnonceClientRef1734566400000 implements MigrationInterface {
  name = 'AddAnnonceClientRef1734566400000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "annonces" ADD "client_ref" uuid`);
    await q.query(`ALTER TABLE "annonces" ADD CONSTRAINT "uq_annonces_client_ref" UNIQUE ("vendeur_id", "client_ref")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "annonces" DROP CONSTRAINT "uq_annonces_client_ref"`);
    await q.query(`ALTER TABLE "annonces" DROP COLUMN "client_ref"`);
  }
}

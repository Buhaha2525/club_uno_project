import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * US-12 : index trigrammes sur le titre seul (sans majuscules ni accents) pour la recherche tolérante
 * aux fautes : `immutable_unaccent($mot) <<% immutable_unaccent(lower(titre))` (strict_word_similarity).
 */
export class AddAnnoncesTitreTrgm1734652800000 implements MigrationInterface {
  name = 'AddAnnoncesTitreTrgm1734652800000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE INDEX "idx_annonces_trgm" ON "annonces" USING gin (immutable_unaccent(lower("titre")) gin_trgm_ops)`,
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "idx_annonces_trgm"`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Annonces, photos et journal d'administration (T-05).
 * Règle d'équipe : une migration fusionnée n'est jamais modifiée ; tout changement = nouvelle migration.
 */
export class CreateAnnonces1734480000000 implements MigrationInterface {
  name = 'CreateAnnonces1734480000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await q.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);
    await q.query(`CREATE EXTENSION IF NOT EXISTS "unaccent"`);
    // unaccent() n'est pas IMMUTABLE : cette enveloppe permet de l'utiliser dans un index.
    await q.query(`
      CREATE FUNCTION "immutable_unaccent"(text) RETURNS text
      LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
      AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$`);

    await q.query(
      `CREATE TYPE "annonce_etat_enum" AS ENUM ('NEUF', 'TRES_BON_ETAT', 'BON_ETAT', 'FONCTIONNEL', 'POUR_PIECES')`,
    );
    await q.query(
      `CREATE TYPE "annonce_statut_enum" AS ENUM ('EN_ATTENTE', 'ACTIVE', 'VENDUE', 'ARCHIVEE', 'REJETEE')`,
    );
    await q.query(`
      CREATE TABLE "annonces" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "slug" varchar(140) NOT NULL,
        "vendeur_id" uuid NOT NULL,
        "categorie_id" uuid NOT NULL,
        "titre" varchar(80) NOT NULL,
        "description" text NOT NULL,
        "etat" "annonce_etat_enum" NOT NULL,
        "prix" integer NOT NULL,
        "negociable" boolean NOT NULL DEFAULT false,
        "ville" varchar(60) NOT NULL,
        "quartier" varchar(80) NOT NULL,
        "telephone" varchar(9) NOT NULL,
        "whatsapp" varchar(9),
        "marque" varchar(60),
        "annee_achat" smallint,
        "couleur" varchar(40),
        "reference" varchar(80),
        "statut" "annonce_statut_enum" NOT NULL DEFAULT 'EN_ATTENTE',
        "motif_rejet" text,
        "vues" integer NOT NULL DEFAULT 0,
        "publiee_le" timestamptz,
        "vendue_le" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_annonces_slug" UNIQUE ("slug"),
        CONSTRAINT "fk_annonces_vendeur" FOREIGN KEY ("vendeur_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_annonces_categorie" FOREIGN KEY ("categorie_id") REFERENCES "categories"("id") ON DELETE RESTRICT,
        CONSTRAINT "ck_annonces_prix" CHECK ("prix" > 0),
        CONSTRAINT "ck_annonces_vues" CHECK ("vues" >= 0),
        CONSTRAINT "ck_annonces_annee_achat" CHECK ("annee_achat" BETWEEN 1990 AND 2100),
        CONSTRAINT "ck_annonces_telephone" CHECK ("telephone" ~ '^(7[05678]|33)[0-9]{7}$'),
        CONSTRAINT "ck_annonces_whatsapp" CHECK ("whatsapp" ~ '^(7[05678]|33)[0-9]{7}$'),
        CONSTRAINT "ck_annonces_motif_rejet" CHECK ("statut" <> 'REJETEE' OR "motif_rejet" IS NOT NULL)
      )`);
    await q.query(`CREATE INDEX "idx_annonces_statut_publiee" ON "annonces" ("statut", "publiee_le" DESC)`);
    await q.query(`CREATE INDEX "idx_annonces_categorie" ON "annonces" ("categorie_id")`);
    await q.query(`CREATE INDEX "idx_annonces_prix" ON "annonces" ("prix")`);
    await q.query(`CREATE INDEX "idx_annonces_ville" ON "annonces" ("ville")`);
    await q.query(`CREATE INDEX "idx_annonces_vendeur" ON "annonces" ("vendeur_id")`);
    await q.query(`CREATE INDEX "idx_annonces_created" ON "annonces" ("created_at")`);
    await q.query(`
      CREATE INDEX "idx_annonces_recherche" ON "annonces"
      USING gin ("immutable_unaccent"(lower("titre" || ' ' || "description")) gin_trgm_ops)`);

    await q.query(`
      CREATE TABLE "photos" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "annonce_id" uuid NOT NULL,
        "url" text NOT NULL,
        "public_id" varchar(200) NOT NULL,
        "position" smallint NOT NULL,
        "principale" boolean NOT NULL DEFAULT false,
        "largeur" integer,
        "hauteur" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_photos_position" UNIQUE ("annonce_id", "position"),
        CONSTRAINT "fk_photos_annonce" FOREIGN KEY ("annonce_id") REFERENCES "annonces"("id") ON DELETE CASCADE,
        CONSTRAINT "ck_photos_position" CHECK ("position" BETWEEN 0 AND 5)
      )`);
    await q.query(`CREATE UNIQUE INDEX "uq_photos_principale" ON "photos" ("annonce_id") WHERE "principale"`);

    await q.query(`
      CREATE TYPE "admin_log_action_enum" AS ENUM (
        'ANNONCE_VALIDEE', 'ANNONCE_REJETEE', 'ANNONCE_SUPPRIMEE',
        'VENDEUR_SUSPENDU', 'VENDEUR_REACTIVE', 'VENDEUR_SUPPRIME',
        'CATEGORIE_CREEE', 'CATEGORIE_MODIFIEE'
      )`);
    await q.query(`CREATE TYPE "admin_log_entite_enum" AS ENUM ('ANNONCE', 'VENDEUR', 'CATEGORIE')`);
    await q.query(`
      CREATE TABLE "admin_logs" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "admin_id" uuid,
        "admin_nom" varchar(130) NOT NULL,
        "action" "admin_log_action_enum" NOT NULL,
        "entite" "admin_log_entite_enum" NOT NULL,
        "entite_id" uuid NOT NULL,
        "details" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_admin_logs_admin" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await q.query(`CREATE INDEX "idx_admin_logs_created" ON "admin_logs" ("created_at" DESC)`);
    await q.query(`CREATE INDEX "idx_admin_logs_entite" ON "admin_logs" ("entite", "entite_id")`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "admin_logs"`);
    await q.query(`DROP TYPE "admin_log_entite_enum"`);
    await q.query(`DROP TYPE "admin_log_action_enum"`);
    await q.query(`DROP TABLE "photos"`);
    await q.query(`DROP TABLE "annonces"`);
    await q.query(`DROP TYPE "annonce_statut_enum"`);
    await q.query(`DROP TYPE "annonce_etat_enum"`);
    await q.query(`DROP FUNCTION "immutable_unaccent"(text)`);
    await q.query(`DROP EXTENSION IF EXISTS "unaccent"`);
    await q.query(`DROP EXTENSION IF EXISTS "pg_trgm"`);
    // pgcrypto reste : la table users (migration précédente) en dépend pour gen_random_uuid().
  }
}

import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { AnnonceStatut, EtatProduit } from '../../common/enums';
import { Category } from '../categories/category.entity';
import { User } from '../users/user.entity';
import { Photo } from './photo.entity';

/**
 * Annonce d'un vendeur (CDC §9.2, complété : quartier, marque, année d'achat, couleur, référence,
 * WhatsApp, motif de rejet, vues).
 *
 * Index déclarés `synchronize: false` : définis dans la migration avec un tri ou une expression
 * que TypeORM ne sait pas décrire ; il ne doit ni les recréer ni les supprimer.
 * - idx_annonces_statut_publiee : (statut, publiee_le DESC) — catalogue des annonces actives, plus récentes d'abord
 * - idx_annonces_recherche : GIN pg_trgm sur immutable_unaccent(lower(titre || ' ' || description)) — mot trouvé tel quel.
 * - idx_annonces_trgm : GIN pg_trgm sur immutable_unaccent(lower(titre)) — mot trouvé malgré une faute (US-12).
 *   La recherche (recherche.ts) filtre avec exactement les mêmes expressions pour utiliser ces index.
 */
@Entity('annonces')
@Unique('uq_annonces_slug', ['slug'])
@Unique('uq_annonces_client_ref', ['vendeurId', 'clientRef'])
@Index('idx_annonces_statut_publiee', { synchronize: false })
@Index('idx_annonces_recherche', { synchronize: false })
@Index('idx_annonces_trgm', { synchronize: false })
@Index('idx_annonces_categorie', ['categorieId'])
@Index('idx_annonces_prix', ['prix'])
@Index('idx_annonces_ville', ['ville'])
@Index('idx_annonces_vendeur', ['vendeurId'])
@Index('idx_annonces_created', ['createdAt'])
@Check('ck_annonces_prix', `"prix" > 0`)
@Check('ck_annonces_vues', `"vues" >= 0`)
@Check('ck_annonces_annee_achat', `"annee_achat" BETWEEN 1990 AND 2100`)
@Check('ck_annonces_telephone', `"telephone" ~ '^(7[05678]|33)[0-9]{7}$'`)
@Check('ck_annonces_whatsapp', `"whatsapp" ~ '^(7[05678]|33)[0-9]{7}$'`)
@Check('ck_annonces_motif_rejet', `"statut" <> 'REJETEE' OR "motif_rejet" IS NOT NULL`)
export class Annonce {
  @PrimaryGeneratedColumn('uuid') id!: string;

  /** Identifiant d'URL généré depuis le titre (ex. hp-elitebook-840-g6-3f9a), unique */
  @Column({ length: 140 }) slug!: string;

  @Column({ name: 'vendeur_id', type: 'uuid' }) vendeurId!: string;

  /** Supprimer le vendeur supprime ses annonces (et leurs photos). */
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendeur_id', foreignKeyConstraintName: 'fk_annonces_vendeur' })
  vendeur?: User;

  @Column({ name: 'categorie_id', type: 'uuid' }) categorieId!: string;

  /** Une catégorie utilisée ne peut pas être supprimée : l'admin la désactive (US-22). */
  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categorie_id', foreignKeyConstraintName: 'fk_annonces_categorie' })
  categorie?: Category;

  @Column({ length: 80 }) titre!: string;

  @Column({ type: 'text' }) description!: string;

  @Column({ type: 'enum', enum: EtatProduit, enumName: 'annonce_etat_enum' }) etat!: EtatProduit;

  /** Prix en FCFA, entier strictement positif */
  @Column({ type: 'integer' }) prix!: number;

  @Column({ default: false }) negociable!: boolean;

  @Column({ length: 60 }) ville!: string;

  @Column({ length: 80 }) quartier!: string;

  /** Contact (9 chiffres) — jamais renvoyé par l'API publique (point 6 de « Points à arbitrer ») */
  @Column({ length: 9 }) telephone!: string;

  @Column({ type: 'varchar', length: 9, nullable: true }) whatsapp!: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true }) marque!: string | null;

  @Column({ name: 'annee_achat', type: 'smallint', nullable: true }) anneeAchat!: number | null;

  @Column({ type: 'varchar', length: 40, nullable: true }) couleur!: string | null;

  /** Numéro de série ou référence constructeur */
  @Column({ type: 'varchar', length: 80, nullable: true }) reference!: string | null;

  @Column({ type: 'enum', enum: AnnonceStatut, enumName: 'annonce_statut_enum', default: AnnonceStatut.EN_ATTENTE })
  statut!: AnnonceStatut;

  /** Obligatoire quand l'annonce est rejetée, effacé quand elle repasse en attente */
  @Column({ name: 'motif_rejet', type: 'text', nullable: true }) motifRejet!: string | null;

  @Column({ type: 'integer', default: 0 }) vues!: number;

  /** Date de la première validation : ordre du catalogue */
  @Column({ name: 'publiee_le', type: 'timestamptz', nullable: true }) publieeLe!: Date | null;

  @Column({ name: 'vendue_le', type: 'timestamptz', nullable: true }) vendueLe!: Date | null;

  /** Référence d'envoi du navigateur : rend POST /annonces rejouable sans doublon (US-06) */
  @Column({ name: 'client_ref', type: 'uuid', nullable: true }) clientRef!: string | null;

  @OneToMany(() => Photo, (p) => p.annonce) photos?: Photo[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}

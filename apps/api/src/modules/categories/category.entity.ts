import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('categories')
@Index('idx_categories_actif_ordre', ['actif', 'ordre'])
@Check('ck_categories_slug', `"slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`)
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 80 })
  nom!: string;

  /** Identifiant d'URL, ex. « ordinateurs-portables » (/catalogue?categorie=…) */
  @Column({ length: 80, unique: true })
  slug!: string;

  /** Nom d'icône Lucide en kebab-case, ex. « laptop » (https://lucide.dev/icons) */
  @Column({ length: 40 })
  icone!: string;

  @Column({ type: 'smallint' })
  ordre!: number;

  /** Une catégorie désactivée disparaît du catalogue et du formulaire de dépôt (US-25). */
  @Column({ default: true })
  actif!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

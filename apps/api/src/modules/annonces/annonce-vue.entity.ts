import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Annonce } from './annonce.entity';

/**
 * Dernière vue comptée par annonce et par visiteur (US-19) : une vue par visiteur et par annonce sur 24 h.
 * `visiteur` : empreinte HMAC-SHA256 (64 caractères hexadécimaux) de l'identifiant anonyme du navigateur,
 * ou à défaut de l'adresse IP et du navigateur. Ni l'identifiant ni l'IP ne sont gardés en clair.
 * Les lignes de plus de 24 h ne servent plus et sont purgées régulièrement.
 */
@Entity('annonce_vues')
@Index('idx_annonce_vues_vu_le', ['vuLe'])
export class AnnonceVue {
  @PrimaryColumn({ name: 'annonce_id', type: 'uuid', primaryKeyConstraintName: 'pk_annonce_vues' })
  annonceId!: string;

  @PrimaryColumn({ type: 'char', length: 64, primaryKeyConstraintName: 'pk_annonce_vues' }) visiteur!: string;

  @ManyToOne(() => Annonce, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'annonce_id', foreignKeyConstraintName: 'fk_annonce_vues_annonce' })
  annonce?: Annonce;

  @Column({ name: 'vu_le', type: 'timestamptz', default: () => 'now()' }) vuLe!: Date;
}

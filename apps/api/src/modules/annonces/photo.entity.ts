import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Annonce } from './annonce.entity';

/** Nombre maximum de photos par annonce (CDC Épic 6) : positions 0 à 5. */
export const PHOTOS_MAX = 6;

/**
 * Photo d'une annonce, stockée chez Cloudinary (US-07).
 * - 6 photos au plus : position 0–5 et unique par annonce.
 * - Une seule photo principale : index unique partiel uq_photos_principale (dans la migration).
 * - Au moins une photo : vérifié par l'API à la création (US-09), pas par la base.
 */
@Entity('photos')
@Unique('uq_photos_position', ['annonceId', 'position'])
@Index('uq_photos_principale', { synchronize: false })
@Check('ck_photos_position', `"position" BETWEEN 0 AND ${PHOTOS_MAX - 1}`)
export class Photo {
  @PrimaryGeneratedColumn('uuid') id!: string;

  @Column({ name: 'annonce_id', type: 'uuid' }) annonceId!: string;

  @ManyToOne(() => Annonce, (a) => a.photos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'annonce_id', foreignKeyConstraintName: 'fk_photos_annonce' })
  annonce?: Annonce;

  /** URL de livraison Cloudinary (https) */
  @Column({ type: 'text' }) url!: string;

  /** Identifiant Cloudinary, pour supprimer le fichier avec la photo */
  @Column({ name: 'public_id', length: 200 }) publicId!: string;

  @Column({ type: 'smallint' }) position!: number;

  @Column({ default: false }) principale!: boolean;

  @Column({ type: 'integer', nullable: true }) largeur!: number | null;

  @Column({ type: 'integer', nullable: true }) hauteur!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

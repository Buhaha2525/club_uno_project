import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Role, UserStatut } from '../../common/enums';

@Entity('users')
@Check('ck_users_telephone', `"telephone" ~ '^(7[05678]|33)[0-9]{7}$'`)
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;

  @Column({ length: 60 }) prenom!: string;

  @Column({ length: 60 }) nom!: string;

  /** Identifiant de connexion : 9 chiffres normalisés, unique (ex. 771234567) */
  @Column({ length: 9, unique: true }) telephone!: string;

  @Column({ type: 'varchar', length: 120, nullable: true }) email!: string | null;

  /** Jamais renvoyé par défaut dans les requêtes */
  @Column({ name: 'password_hash', select: false }) passwordHash!: string;

  @Column({ length: 60 }) ville!: string;

  @Column({ type: 'enum', enum: Role, enumName: 'user_role_enum', default: Role.VENDEUR }) role!: Role;

  @Column({ type: 'enum', enum: UserStatut, enumName: 'user_statut_enum', default: UserStatut.EN_ATTENTE_OTP })
  statut!: UserStatut;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}

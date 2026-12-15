import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Code de vérification envoyé par SMS. Seul son hash bcrypt est stocké. */
@Entity('otp_codes')
export class OtpCode {
  @PrimaryGeneratedColumn('uuid') id!: string;

  @Column({ length: 9 }) telephone!: string;

  @Column({ name: 'code_hash' }) codeHash!: string;

  @Column({ type: 'smallint', default: 0 }) essais!: number;

  @Column({ name: 'expire_le', type: 'timestamptz' }) expireLe!: Date;

  @Column({ default: false }) utilise!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

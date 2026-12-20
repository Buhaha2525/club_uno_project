import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AdminAction, AdminEntite } from '../../common/enums';
import { User } from '../users/user.entity';

/**
 * Journal des actions d'administration (US-23) : qui, quoi, quand, sur quelle entité.
 * Lignes jamais modifiées. Si le compte admin est supprimé, la ligne reste (admin_id à NULL)
 * avec le nom de l'admin conservé dans admin_nom.
 * idx_admin_logs_created : (created_at DESC), défini dans la migration.
 */
@Entity('admin_logs')
@Index('idx_admin_logs_created', { synchronize: false })
@Index('idx_admin_logs_entite', ['entite', 'entiteId'])
export class AdminLog {
  @PrimaryGeneratedColumn('uuid') id!: string;

  @Column({ name: 'admin_id', type: 'uuid', nullable: true }) adminId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'admin_id', foreignKeyConstraintName: 'fk_admin_logs_admin' })
  admin?: User | null;

  /** Prénom et nom de l'admin au moment de l'action */
  @Column({ name: 'admin_nom', length: 130 }) adminNom!: string;

  @Column({ type: 'enum', enum: AdminAction, enumName: 'admin_log_action_enum' }) action!: AdminAction;

  @Column({ type: 'enum', enum: AdminEntite, enumName: 'admin_log_entite_enum' }) entite!: AdminEntite;

  @Column({ name: 'entite_id', type: 'uuid' }) entiteId!: string;

  /** Contexte : motif de rejet, ancien / nouveau statut… */
  @Column({ type: 'jsonb', nullable: true }) details!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

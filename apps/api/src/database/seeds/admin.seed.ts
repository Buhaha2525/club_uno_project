import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Role, UserStatut } from '../../common/enums';
import { normalizePhone } from '../../common/phone.util';
import { BCRYPT_ROUNDS } from '../../modules/auth/auth.service';
import { User } from '../../modules/users/user.entity';

export interface AdminSeedEnv {
  ADMIN_PHONE?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_PRENOM?: string;
  ADMIN_NOM?: string;
}

export type AdminSeedResult =
  { statut: 'ignore'; raison: string } | { statut: 'cree' | 'deja-present' | 'mis-a-jour'; telephone: string };

export const ADMIN_PASSWORD_MIN = 12;

/**
 * Compte administrateur initial (ADMIN_PHONE / ADMIN_PASSWORD).
 * - `reset: false` (db:seed) : crée le compte s'il n'existe pas, sinon n'y touche pas.
 * - `reset: true` (seed:admin) : crée, ou remplace le mot de passe et passe le compte ADMIN + ACTIF.
 */
export async function seedAdmin(ds: DataSource, env: AdminSeedEnv, { reset = false } = {}): Promise<AdminSeedResult> {
  if (!env.ADMIN_PHONE && !env.ADMIN_PASSWORD) {
    return { statut: 'ignore', raison: 'ADMIN_PHONE et ADMIN_PASSWORD absents du .env' };
  }
  const telephone = normalizePhone(env.ADMIN_PHONE ?? '');
  if (!telephone) throw new Error('ADMIN_PHONE manquant ou invalide (numéro sénégalais)');
  const password = env.ADMIN_PASSWORD ?? '';
  if (password.length < ADMIN_PASSWORD_MIN) {
    throw new Error(`ADMIN_PASSWORD doit contenir au moins ${ADMIN_PASSWORD_MIN} caractères`);
  }

  const repo = ds.getRepository(User);
  const existing = await repo.findOne({ where: { telephone } });
  if (existing && !reset) {
    if (existing.role !== Role.ADMIN) {
      throw new Error(
        `Le numéro ${telephone} appartient déjà à un vendeur. Pour le promouvoir administrateur : npm run seed:admin -w apps/api`,
      );
    }
    return { statut: 'deja-present', telephone };
  }

  await repo.save(
    repo.create({
      id: existing?.id,
      telephone,
      prenom: env.ADMIN_PRENOM || existing?.prenom || 'Admin',
      nom: env.ADMIN_NOM || existing?.nom || 'SecondTech',
      ville: existing?.ville ?? 'Dakar',
      email: existing?.email ?? null,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      role: Role.ADMIN,
      statut: UserStatut.ACTIF,
    }),
  );
  return { statut: existing ? 'mis-a-jour' : 'cree', telephone };
}

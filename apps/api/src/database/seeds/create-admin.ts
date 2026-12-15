/**
 * Crée (ou promeut) un compte administrateur.
 *   ADMIN_PHONE="77 000 00 00" ADMIN_PASSWORD="…" ADMIN_PRENOM="Awa" ADMIN_NOM="Ndiaye" npm run seed:admin
 * Si le numéro existe déjà, le compte passe ADMIN + ACTIF et son mot de passe est remplacé.
 */
import * as bcrypt from 'bcrypt';
import { Role, UserStatut } from '../../common/enums';
import { normalizePhone } from '../../common/phone.util';
import { BCRYPT_ROUNDS } from '../../modules/auth/auth.service';
import { User } from '../../modules/users/user.entity';
import dataSource from '../data-source';

async function main() {
  const telephone = normalizePhone(process.env.ADMIN_PHONE ?? '');
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!telephone) throw new Error('ADMIN_PHONE manquant ou invalide (numéro sénégalais)');
  if (password.length < 12) throw new Error('ADMIN_PASSWORD doit contenir au moins 12 caractères');

  await dataSource.initialize();
  const repo = dataSource.getRepository(User);
  const existing = await repo.findOne({ where: { telephone } });
  await repo.save(
    repo.create({
      id: existing?.id,
      telephone,
      prenom: process.env.ADMIN_PRENOM ?? existing?.prenom ?? 'Admin',
      nom: process.env.ADMIN_NOM ?? existing?.nom ?? 'SecondTech',
      ville: existing?.ville ?? 'Dakar',
      email: existing?.email ?? null,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      role: Role.ADMIN,
      statut: UserStatut.ACTIF,
    }),
  );
  await dataSource.destroy();
  process.stdout.write(`Administrateur ${existing ? 'mis à jour' : 'créé'} : ${telephone}\n`);
}

main().catch((e: Error) => {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
});

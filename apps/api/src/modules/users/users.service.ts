import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role, UserStatut } from '../../common/enums';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly repo: Repository<User>) {}

  findByPhone(telephone: string): Promise<User | null> {
    return this.repo.findOne({ where: { telephone } });
  }

  /** Inclut le hash du mot de passe (exclu par défaut de toutes les autres lectures). */
  findByPhoneWithPassword(telephone: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.telephone = :telephone', { telephone })
      .getOne();
  }

  findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id } });
  }

  async countByStatut(): Promise<Record<UserStatut, number>> {
    const rows: Array<{ statut: UserStatut; n: string }> = await this.repo
      .createQueryBuilder('u')
      .select('u.statut', 'statut')
      .addSelect('COUNT(*)', 'n')
      .where('u.role = :role', { role: Role.VENDEUR })
      .groupBy('u.statut')
      .getRawMany();
    const out = { [UserStatut.EN_ATTENTE_OTP]: 0, [UserStatut.ACTIF]: 0, [UserStatut.SUSPENDU]: 0 };
    rows.forEach((r) => (out[r.statut] = Number(r.n)));
    return out;
  }

  async updateStatut(id: string, statut: UserStatut): Promise<void> {
    await this.repo.update({ id }, { statut });
  }

  save(user: Partial<User>): Promise<User> {
    return this.repo.save(this.repo.create(user));
  }
}

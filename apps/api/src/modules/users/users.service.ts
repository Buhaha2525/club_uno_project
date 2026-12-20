import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserStatut } from '../../common/enums';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly repo: Repository<User>) {}

  findByPhone(telephone: string): Promise<User | null> {
    return this.repo.findOne({ where: { telephone } });
  }

  async updateStatut(id: string, statut: UserStatut): Promise<void> {
    await this.repo.update({ id }, { statut });
  }

  save(user: Partial<User>): Promise<User> {
    return this.repo.save(this.repo.create(user));
  }
}

import { DataSourceOptions } from 'typeorm';
import { User } from '../modules/users/user.entity';
import { CreateUsers1734220800000 } from '../database/migrations/1734220800000-CreateUsers';

export function databaseOptions(url = process.env.DATABASE_URL): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User],
    migrations: [CreateUsers1734220800000],
    synchronize: false,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  };
}

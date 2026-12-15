import { DataSourceOptions } from 'typeorm';
import { CreateUsers1734220800000 } from '../database/migrations/1734220800000-CreateUsers';
import { CreateOtpCodes1734307200000 } from '../database/migrations/1734307200000-CreateOtpCodes';
import { OtpCode } from '../modules/auth/otp-code.entity';
import { User } from '../modules/users/user.entity';

export function databaseOptions(url = process.env.DATABASE_URL): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User, OtpCode],
    migrations: [CreateUsers1734220800000, CreateOtpCodes1734307200000],
    synchronize: false,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  };
}

import { DataSourceOptions } from 'typeorm';
import { CreateUsers1734220800000 } from '../database/migrations/1734220800000-CreateUsers';
import { CreateOtpCodes1734307200000 } from '../database/migrations/1734307200000-CreateOtpCodes';
import { CreateCategories1734393600000 } from '../database/migrations/1734393600000-CreateCategories';
import { CreateAnnonces1734480000000 } from '../database/migrations/1734480000000-CreateAnnonces';
import { AddAnnonceClientRef1734566400000 } from '../database/migrations/1734566400000-AddAnnonceClientRef';
import { AddAnnoncesTitreTrgm1734652800000 } from '../database/migrations/1734652800000-AddAnnoncesTitreTrgm';
import { CreateAnnonceVues1734739200000 } from '../database/migrations/1734739200000-CreateAnnonceVues';
import { AnnonceVue } from '../modules/annonces/annonce-vue.entity';
import { AdminLog } from '../modules/admin-logs/admin-log.entity';
import { Annonce } from '../modules/annonces/annonce.entity';
import { Photo } from '../modules/annonces/photo.entity';
import { OtpCode } from '../modules/auth/otp-code.entity';
import { Category } from '../modules/categories/category.entity';
import { User } from '../modules/users/user.entity';

export function databaseOptions(url = process.env.DATABASE_URL): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User, OtpCode, Category, Annonce, Photo, AdminLog, AnnonceVue],
    migrations: [
      CreateUsers1734220800000,
      CreateOtpCodes1734307200000,
      CreateCategories1734393600000,
      CreateAnnonces1734480000000,
      AddAnnonceClientRef1734566400000,
      AddAnnoncesTitreTrgm1734652800000,
      CreateAnnonceVues1734739200000,
    ],
    synchronize: false,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  };
}

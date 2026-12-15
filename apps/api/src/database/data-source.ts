import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../config/database';

/** Utilisé par la CLI TypeORM : npm run migration:run */
export default new DataSource(databaseOptions());

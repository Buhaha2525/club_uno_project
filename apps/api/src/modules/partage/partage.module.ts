import { Module } from '@nestjs/common';
import { AnnoncesModule } from '../annonces/annonces.module';
import { PartageController } from './partage.controller';

@Module({ imports: [AnnoncesModule], controllers: [PartageController] })
export class PartageModule {}

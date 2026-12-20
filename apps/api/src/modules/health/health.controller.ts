import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';

@ApiTags('Santé')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DataSource) {}

  /** Vérifie que l'API répond et que la base est joignable (healthcheck Docker, supervision). */
  @Get()
  async check(): Promise<{ status: 'ok'; database: 'ok' }> {
    try {
      await this.db.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'erreur', database: 'injoignable' });
    }
    return { status: 'ok', database: 'ok' };
  }
}

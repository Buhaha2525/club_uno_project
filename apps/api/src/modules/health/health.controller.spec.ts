import { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('répond ok quand la base répond', async () => {
    const db = { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    await expect(new HealthController(db as unknown as DataSource).check()).resolves.toEqual({
      status: 'ok',
      database: 'ok',
    });
  });

  it('503 quand la base est injoignable', async () => {
    const db = { query: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) };
    await expect(new HealthController(db as unknown as DataSource).check()).rejects.toMatchObject({ status: 503 });
  });
});

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CLOCK } from '../src/common/clock';
import { buildValidationPipe } from '../src/common/validation.pipe';
import { ConfigModule } from '../src/config/config.module';
import { databaseOptions } from '../src/config/database';
import { AdminModule } from '../src/modules/admin/admin.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { CategoriesModule } from '../src/modules/categories/categories.module';
import { HealthModule } from '../src/modules/health/health.module';
import { AnnoncesModule } from '../src/modules/annonces/annonces.module';
import { UploadsModule } from '../src/modules/uploads/uploads.module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PartageModule } from '../src/modules/partage/partage.module';
import { NotificationsModule } from '../src/modules/notifications/notifications.module';
import { SmsService } from '../src/modules/notifications/sms.service';
import { MailService } from '../src/modules/notifications/mail.service';
import { DomainEvents, EventsModule } from '../src/common/events/domain-events';
import { Email } from '../src/modules/notifications/messages';

export const TEST_DB_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://secondtech:secondtech@localhost:5432/secondtech_test';

/** SMS factice : garde les messages envoyés pour que les tests lisent le code. */
export class FakeSms {
  sent: Array<{ telephone: string; text: string }> = [];
  failNext = false;
  async send(telephone: string, text: string) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('fournisseur indisponible');
    }
    this.sent.push({ telephone, text });
  }
  lastCode(): string {
    const m = this.sent.at(-1)?.text.match(/\b(\d{6})\b/);
    if (!m) throw new Error('aucun code envoyé');
    return m[1];
  }
}

/** Email factice : garde les emails envoyés. */
export class FakeMail {
  sent: Email[] = [];
  failNext = false;
  async send(email: Email) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('fournisseur email indisponible');
    }
    this.sent.push(email);
  }
}

/** Horloge contrôlable : avance(ms) simule le passage du temps. */
export class FakeClock {
  current = new Date('2026-12-15T10:00:00Z');
  now = () => new Date(this.current);
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** Recrée le schéma à partir des migrations (vérifie aussi qu'elles s'appliquent sur une base vide). */
export async function resetSchema() {
  const ds = new DataSource(databaseOptions(TEST_DB_URL));
  await ds.initialize();
  await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await ds.runMigrations();
  await ds.destroy();
}

export async function createTestApp(opts: { beforeInit?: (app: INestApplication) => void } = {}) {
  process.env.AUTH_RATE_LIMIT_PER_MINUTE ??= '10000';
  process.env.RESEND_RATE_LIMIT_PER_MINUTE ??= '10000';
  process.env.LOGIN_RATE_LIMIT_PER_MINUTE ??= '10000';
  process.env.UPLOAD_RATE_LIMIT_PER_MINUTE ??= '10000';
  process.env.VUE_RATE_LIMIT_PER_MINUTE ??= '10000';
  process.env.UPLOAD_DIR ??= mkdtempSync(join(tmpdir(), 'secondtech-uploads-'));
  const sms = new FakeSms();
  const mail = new FakeMail();
  const clock = new FakeClock();
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule,
      EventsModule,
      TypeOrmModule.forRoot(databaseOptions(TEST_DB_URL)),
      NotificationsModule,
      AuthModule,
      AdminModule,
      CategoriesModule,
      HealthModule,
      UploadsModule,
      AnnoncesModule,
      PartageModule,
    ],
  })
    .overrideProvider(SmsService)
    .useValue(sms)
    .overrideProvider(MailService)
    .useValue(mail)
    .overrideProvider(CLOCK)
    .useValue(clock.now)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication({ logger: false });
  app.useGlobalPipes(buildValidationPipe());
  opts.beforeInit?.(app);
  await app.init();
  return { app, sms, mail, clock, db: app.get(DataSource), events: app.get(DomainEvents) };
}

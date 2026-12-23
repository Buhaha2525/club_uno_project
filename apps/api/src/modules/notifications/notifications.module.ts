import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { NotificationsListener } from './notifications.listener';
import { SmsService } from './sms.service';

@Global()
@Module({
  providers: [SmsService, MailService, NotificationsListener],
  exports: [SmsService, MailService],
})
export class NotificationsModule {}

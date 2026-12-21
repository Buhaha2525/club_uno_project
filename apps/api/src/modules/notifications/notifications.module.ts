import { Global, Module } from '@nestjs/common';
import { ModerationNotifier } from './moderation-notifier';
import { SmsService } from './sms.service';

@Global()
@Module({ providers: [SmsService, ModerationNotifier], exports: [SmsService, ModerationNotifier] })
export class NotificationsModule {}

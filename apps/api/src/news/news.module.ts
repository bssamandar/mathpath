/** News and announcements for the home page. */
import type { AppConfig } from '@mathpath/config';
import type { Database } from '@mathpath/db';
import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { BUSINESS_RULES } from '../config/tokens';
import { DB } from '../database/database.module';
import { NewsController } from './news.controller';
import { NewsService } from './news.service';

@Module({
  controllers: [NewsController],
  providers: [
    {
      provide: NewsService,
      inject: [DB, AuditService, BUSINESS_RULES],
      useFactory: (db: Kysely<Database>, audit: AuditService, rules: AppConfig) =>
        new NewsService(db, audit, rules.content.defaultLocale),
    },
  ],
})
export class NewsModule {}

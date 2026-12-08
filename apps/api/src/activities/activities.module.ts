/** Interactive exercises for learners and their publishing in the studio. */
import type { AppConfig } from '@mathpath/config';
import type { Database } from '@mathpath/db';
import { Module } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { Clock } from '../common/clock';
import { BUSINESS_RULES } from '../config/tokens';
import { Entitlements } from '../content/catalogue.service';
import { ContentModule } from '../content/content.module';
import { LearningModule } from '../learning/learning.module';
import { LearningService } from '../learning/learning.service';
import { DB } from '../database/database.module';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';
import { StudioVisualsService } from './studio-visuals.service';

@Module({
  imports: [ContentModule, LearningModule],
  controllers: [ActivitiesController],
  providers: [
    {
      provide: ActivitiesService,
      inject: [DB, AuditService, Clock, Entitlements, BUSINESS_RULES, LearningService],
      useFactory: (
        db: Kysely<Database>,
        audit: AuditService,
        clock: Clock,
        entitlements: Entitlements,
        rules: AppConfig,
        learning: LearningService,
      ) => new ActivitiesService(db, audit, clock, entitlements, rules.content, learning),
    },
    {
      provide: StudioVisualsService,
      inject: [DB, AuditService, ActivitiesService, BUSINESS_RULES],
      useFactory: (
        db: Kysely<Database>,
        audit: AuditService,
        activities: ActivitiesService,
        rules: AppConfig,
      ) => new StudioVisualsService(db, audit, activities, rules.content),
    },
  ],
})
export class ActivitiesModule {}

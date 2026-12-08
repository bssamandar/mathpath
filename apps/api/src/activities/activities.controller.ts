/** Interactive exercises (docs/api/openapi.yaml, tag Activities). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { AppConfig } from '@mathpath/config';
import type { Request } from 'express';
import { z } from 'zod';
import { parseInput } from '../common/validation';
import { BUSINESS_RULES } from '../config/tokens';
import { readerLocale } from '../content/content.controller';
import type { AuthedRequest } from '../identity/auth.guard';
import { Access } from '../identity/permissions';
import { ActivitiesService } from './activities.service';
import { answerBody } from './grading';

const id = z.uuid();

@Controller()
export class ActivitiesController {
  constructor(
    private readonly activities: ActivitiesService,
    @Inject(BUSINESS_RULES) private readonly rules: AppConfig,
  ) {}

  /** GET /topics/{topicId}/activities: empty while the feature is off. */
  @Get('topics/:topicId/activities')
  @Access('assessment:take')
  async forTopic(
    @Param('topicId') topicId: string,
    @Query('locale') locale: unknown,
    @Req() req: AuthedRequest,
  ) {
    return {
      items: await this.activities.forTopic(
        req.auth!.userId,
        parseInput(id, topicId),
        readerLocale(req as unknown as Request, locale, this.rules.content.defaultLocale),
      ),
    };
  }

  /** POST /activities/{revisionId}/attempts: graded on the server. */
  @Post('activities/:revisionId/attempts')
  @HttpCode(200)
  @Access('assessment:take')
  attempt(
    @Param('revisionId') revisionId: string,
    @Body() raw: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.attempt(
      req.auth!.userId,
      parseInput(id, revisionId),
      parseInput(answerBody, raw ?? {}),
    );
  }

  /** POST /activities/{revisionId}/instances: a new task of a generated exercise. */
  @Post('activities/:revisionId/instances')
  @HttpCode(200)
  @Access('assessment:take')
  newInstance(
    @Param('revisionId') revisionId: string,
    @Query('locale') locale: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.newInstance(
      req.auth!.userId,
      parseInput(id, revisionId),
      readerLocale(req as unknown as Request, locale, this.rules.content.defaultLocale),
    );
  }

  /** POST /activities/{revisionId}/explore: the picture and read-outs at slider values. */
  @Post('activities/:revisionId/explore')
  @HttpCode(200)
  @Access('assessment:take')
  explore(
    @Param('revisionId') revisionId: string,
    @Body() raw: unknown,
    @Query('locale') locale: unknown,
    @Req() req: AuthedRequest,
  ) {
    const { values } = parseInput(
      z.strictObject({ values: z.record(z.string().regex(/^[a-z][a-z0-9]{0,11}$/), z.number()) }),
      raw ?? {},
    );
    return this.activities.explore(
      req.auth!.userId,
      parseInput(id, revisionId),
      values,
      readerLocale(req as unknown as Request, locale, this.rules.content.defaultLocale),
    );
  }

  /** GET /studio/topics/{topicId}/visuals */
  @Get('studio/topics/:topicId/visuals')
  @Access('content:author')
  async studioList(@Param('topicId') topicId: string) {
    return { items: await this.activities.studioList(parseInput(id, topicId)) };
  }

  /** POST /studio/visual-revisions/{revisionId}/publish */
  @Post('studio/visual-revisions/:revisionId/publish')
  @HttpCode(200)
  @Access('content:publish')
  publish(@Param('revisionId') revisionId: string, @Req() req: AuthedRequest) {
    return this.activities.publish(req.auth!, parseInput(id, revisionId));
  }
}

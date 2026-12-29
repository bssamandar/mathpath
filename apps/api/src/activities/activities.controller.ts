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
import { StudioVisualsService, studioAssetInput } from './studio-visuals.service';
import { answerBody } from './grading';

const id = z.uuid();

@Controller()
export class ActivitiesController {
  constructor(
    private readonly activities: ActivitiesService,
    private readonly studio: StudioVisualsService,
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

  /** POST /studio/topics/{topicId}/visuals/check: problems and a preview, nothing is saved. */
  @Post('studio/topics/:topicId/visuals/check')
  @HttpCode(200)
  @Access('content:author')
  check(@Param('topicId') topicId: string, @Body() raw: unknown) {
    return this.studio.check(parseInput(id, topicId), parseInput(studioAssetInput, raw));
  }

  /** POST /studio/topics/{topicId}/visuals: save as a draft. */
  @Post('studio/topics/:topicId/visuals')
  @HttpCode(201)
  @Access('content:author')
  save(@Param('topicId') topicId: string, @Body() raw: unknown, @Req() req: AuthedRequest) {
    return this.studio.save(req.auth!, parseInput(id, topicId), parseInput(studioAssetInput, raw));
  }

  /** GET /studio/visual-revisions/{revisionId} */
  @Get('studio/visual-revisions/:revisionId')
  @Access('content:author')
  detail(@Param('revisionId') revisionId: string) {
    return this.studio.detail(parseInput(id, revisionId));
  }

  /** POST /studio/visual-revisions/{revisionId}/submit */
  @Post('studio/visual-revisions/:revisionId/submit')
  @HttpCode(200)
  @Access('content:author')
  submit(@Param('revisionId') revisionId: string, @Req() req: AuthedRequest) {
    return this.studio.submit(req.auth!, parseInput(id, revisionId));
  }

  /** POST /studio/visual-revisions/{revisionId}/review */
  @Post('studio/visual-revisions/:revisionId/review')
  @HttpCode(200)
  @Access('content:review')
  review(@Param('revisionId') revisionId: string, @Body() raw: unknown, @Req() req: AuthedRequest) {
    const body = parseInput(
      z.strictObject({
        decision: z.enum(['approved', 'changes_requested']),
        comment: z.string().max(500).optional(),
      }),
      raw,
    );
    return this.studio.review(req.auth!, parseInput(id, revisionId), body.decision, body.comment);
  }
}

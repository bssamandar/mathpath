/** News (docs/api/openapi.yaml, tag News): public list; staff manage it in the studio. */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { AppConfig } from '@mathpath/config';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { parseInput } from '../common/validation';
import { BUSINESS_RULES } from '../config/tokens';
import { readerLocale } from '../content/content.controller';
import type { AuthedRequest } from '../identity/auth.guard';
import { Access } from '../identity/permissions';
import { NewsService, newsChange, newsInput } from './news.service';

const id = z.uuid();

@Controller()
export class NewsController {
  constructor(
    private readonly news: NewsService,
    @Inject(BUSINESS_RULES) private readonly rules: AppConfig,
  ) {}

  /** GET /news: the home page list. A minute of caching keeps a busy home page off the database. */
  @Get('news')
  @Access('public')
  async published(
    @Req() req: Request,
    @Query('locale') locale: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return {
      items: await this.news.published(readerLocale(req, locale, this.rules.content.defaultLocale)),
    };
  }

  /** GET /studio/news */
  @Get('studio/news')
  @Access('content:publish')
  async list() {
    return { items: await this.news.list() };
  }

  /** POST /studio/news: a draft post. */
  @Post('studio/news')
  @HttpCode(201)
  @Access('content:publish')
  create(@Body() raw: unknown, @Req() req: AuthedRequest) {
    return this.news.create(req.auth!, parseInput(newsInput, raw));
  }

  /** PATCH /studio/news/{newsId}: edit, pin, publish, unpublish or archive. */
  @Patch('studio/news/:newsId')
  @Access('content:publish')
  update(@Param('newsId') newsId: string, @Body() raw: unknown, @Req() req: AuthedRequest) {
    return this.news.update(req.auth!, parseInput(id, newsId), parseInput(newsChange, raw));
  }
}

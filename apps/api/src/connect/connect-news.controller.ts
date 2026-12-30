import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  CN_PICTURE_BYTES,
  CnId,
  CnItemChange,
  CnItemsQuery,
  CnPictureSize,
  CnRef,
  CnSourceAdd,
  CnSourceSwitch,
  CnStoriesQuery,
  CnStoryChange,
  CnStorySave,
  CnTry,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { bytesOf } from '../common/bytes-of.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ConnectNews } from './connect-news.service.js';

const Id = new ZodPipe(CnId);
const Ref = new ZodPipe(CnRef);

/**
 * Daily News in SampConnect: stories our own team writes, and the free sources. Publishers' stories are never saved, here
 * or there; the log names a source or a story of ours, never the words of a publisher.
 */
@Controller('connect/news')
export class ConnectNewsController {
  constructor(
    private readonly news: ConnectNews,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]> = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.news.${action}`,
      targetType: 'connect_news',
      ...extra,
    });
  }
  private said = (b: z.output<typeof CnStorySave>, state: string) => ({
    state,
    title: b.title.slice(0, 80),
    language: b.lang,
    categories: b.cats,
    countries: b.countries,
    picture: Boolean(b.picture),
    publishAt: b.when,
  });

  @RequirePermissions('connect.read')
  @Get()
  control(@CurrentPrincipal() p: Principal) {
    return this.news.control(p.id);
  }
  @RequirePermissions('connect.manage')
  @Post('run')
  @HttpCode(200)
  async run(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.news.run(p.id);
    await this.log(req, 'read_now');
    return {};
  }

  /** Reads a feed once and shows what would come in; nothing is kept. */
  @RequirePermissions('connect.manage')
  @Post('try')
  @HttpCode(200)
  try(@Body(new ZodPipe(CnTry)) b: CnTry, @CurrentPrincipal() p: Principal) {
    return this.news.try(p.id, b);
  }
  @RequirePermissions('connect.manage')
  @Post('sources')
  @HttpCode(200)
  async addSource(
    @Body(new ZodPipe(CnSourceAdd)) b: z.output<typeof CnSourceAdd>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.news.addSource(p.id, b);
    await this.log(req, 'source_added', { after: b });
    return {};
  }
  @RequirePermissions('connect.manage')
  @Patch('sources/:id')
  async switchSource(
    @Param('id', Ref) id: string,
    @Body(new ZodPipe(CnSourceSwitch)) b: z.output<typeof CnSourceSwitch>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.news.switchSource(p.id, id, b.on);
    await this.log(req, 'source_switched', { targetId: id, after: b });
    return {};
  }
  @RequirePermissions('connect.manage')
  @Delete('sources/:id')
  async dropSource(@Param('id', Ref) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.news.dropSource(p.id, id);
    await this.log(req, 'source_removed', { targetId: id });
    return {};
  }

  @RequirePermissions('connect.read')
  @Get('stories')
  items(@Query(new ZodPipe(CnItemsQuery)) q: CnItemsQuery, @CurrentPrincipal() p: Principal) {
    return this.news.items(p.id, q);
  }
  @RequirePermissions('connect.manage')
  @Patch('stories/:id')
  async changeItem(
    @Param('id', Ref) id: string,
    @Body(new ZodPipe(CnItemChange)) b: CnItemChange,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.news.changeItem(p.id, id, b);
    await this.log(req, 'story_set', { targetId: id, after: b });
    return {};
  }

  @RequirePermissions('connect.read')
  @Get('own')
  stories(@Query(new ZodPipe(CnStoriesQuery)) q: CnStoriesQuery, @CurrentPrincipal() p: Principal) {
    return this.news.stories(p.id, q);
  }
  @RequirePermissions('connect.manage')
  @Post('own')
  @HttpCode(200)
  async write(
    @Body(new ZodPipe(CnStorySave)) b: z.output<typeof CnStorySave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.news.save(p.id, null, b);
    await this.log(req, 'written', { targetId: r.id, after: this.said(b, r.state) });
    return r;
  }
  @RequirePermissions('connect.manage')
  @Post('own/pictures')
  @HttpCode(200)
  async addPicture(
    @Query(new ZodPipe(CnPictureSize)) size: z.output<typeof CnPictureSize>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.news.addPicture(p.id, size, await bytesOf(req, CN_PICTURE_BYTES));
  }
  @RequirePermissions('connect.read')
  @Get('own/pictures/:id')
  async picture(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Res() res: Response) {
    const f = await this.news.picture(p.id, id);
    const bytes = Buffer.from(await f.arrayBuffer());
    res
      .set('content-type', f.headers.get('content-type') ?? 'application/octet-stream')
      .set('cache-control', 'private, no-store')
      .set('x-content-type-options', 'nosniff')
      .end(bytes);
  }
  @RequirePermissions('connect.manage')
  @Put('own/:id')
  async edit(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CnStorySave)) b: z.output<typeof CnStorySave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.news.save(p.id, id, b);
    await this.log(req, 'edited', { targetId: id, after: this.said(b, r.state) });
    return r;
  }
  @RequirePermissions('connect.manage')
  @Patch('own/:id')
  async change(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CnStoryChange)) b: CnStoryChange,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.news.change(p.id, id, b);
    await this.log(req, 'changed', { targetId: id, after: b });
    return r;
  }
  @RequirePermissions('connect.manage')
  @Delete('own/:id')
  async remove(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.news.remove(p.id, id);
    await this.log(req, 'deleted', { targetId: id });
    return {};
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  PayloadTooLargeException,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CP_PIECE_BYTES,
  CpCommunityOrder,
  CpCommunitySave,
  CpId,
  CpMediaStart,
  CpPostChange,
  CpPostSave,
  CpPostsDelete,
  CpPostsQuery,
  CpReach,
  CpSettingsSave,
  type CpSettings,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ConnectPosts } from './connect-posts.service.js';

const Id = new ZodPipe(CpId);
const Piece = new ZodPipe(z.string().regex(/^\d{1,4}$/));

async function bytesOf(req: Request): Promise<Uint8Array> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > CP_PIECE_BYTES) throw new PayloadTooLargeException('This part is too large');
    parts.push(c);
  }
  return new Uint8Array(Buffer.concat(parts));
}

/**
 * Community Posts in SampConnect: MADP is the only place they are written. Members read, react, comment and share;
 * MADP gets numbers and the comments under a post, never who follows a community or who saw a post.
 */
@Controller('connect/community-posts')
export class ConnectPostsController {
  constructor(
    private readonly posts: ConnectPosts,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]> = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `connect.posts.${action}`,
      targetType: 'connect_posts',
      ...extra,
    });
  }

  @RequirePermissions('connect.read')
  @Get()
  list(@Query(new ZodPipe(CpPostsQuery)) q: CpPostsQuery, @CurrentPrincipal() p: Principal) {
    return this.posts.list(p.id, q);
  }
  @RequirePermissions('connect.manage')
  @Post()
  @HttpCode(200)
  async create(
    @Body(new ZodPipe(CpPostSave)) b: z.output<typeof CpPostSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.posts.save(p.id, null, b);
    await this.log(req, 'created', { targetId: r.postId, after: this.said(b, r.state) });
    return r;
  }
  private said = (b: z.output<typeof CpPostSave>, state: string) => ({
    state,
    format: b.format,
    title: b.title.slice(0, 80),
    everyone: b.everyone,
    communities: b.communityIds,
    files: b.media.length,
    publishAt: b.when,
    alert: b.alert,
  });

  @RequirePermissions('connect.read')
  @Get('settings')
  settings(@CurrentPrincipal() p: Principal) {
    return this.posts.settings(p.id);
  }
  @RequirePermissions('connect.manage')
  @Patch('settings')
  async saveSettings(
    @Body(new ZodPipe(CpSettingsSave)) b: z.output<typeof CpSettingsSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { reason, ...patch } = b;
    const was = await this.posts.settings(p.id);
    await this.posts.saveSettings(p.id, patch);
    await this.log(req, 'settings', {
      before: Object.fromEntries(Object.keys(patch).map((k) => [k, was[k as keyof CpSettings]])),
      after: patch,
      reason,
    });
    return {};
  }

  @RequirePermissions('connect.read')
  @Get('communities')
  communities(@CurrentPrincipal() p: Principal) {
    return this.posts.communities(p.id);
  }
  @RequirePermissions('connect.manage')
  @Post('communities')
  @HttpCode(200)
  async addCommunity(
    @Body(new ZodPipe(CpCommunitySave)) b: z.output<typeof CpCommunitySave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.posts.saveCommunity(p.id, null, b);
    await this.log(req, 'community_added', { after: b });
    return {};
  }
  @RequirePermissions('connect.manage')
  @Put('communities/order')
  async order(
    @Body(new ZodPipe(CpCommunityOrder)) b: z.output<typeof CpCommunityOrder>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.posts.order(p.id, b.ids);
    await this.log(req, 'communities_ordered', { after: { ids: b.ids } });
    return {};
  }
  @RequirePermissions('connect.manage')
  @Put('communities/:id')
  async editCommunity(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CpCommunitySave)) b: z.output<typeof CpCommunitySave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const was = (await this.posts.communities(p.id)).find((c) => c.communityId === id);
    await this.posts.saveCommunity(p.id, id, b);
    await this.log(req, 'community_changed', { targetId: id, before: was, after: b });
    return {};
  }
  @RequirePermissions('connect.manage')
  @Delete('communities/:id')
  async dropCommunity(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const was = (await this.posts.communities(p.id)).find((c) => c.communityId === id);
    await this.posts.dropCommunity(p.id, id);
    await this.log(req, 'community_deleted', { targetId: id, before: was });
    return {};
  }

  /** How many members would hear of it: a number, never who. */
  @RequirePermissions('connect.manage')
  @Post('reach')
  @HttpCode(200)
  reach(@Body(new ZodPipe(CpReach)) b: CpReach, @CurrentPrincipal() p: Principal) {
    return this.posts.reach(p.id, b);
  }
  @RequirePermissions('connect.manage')
  @Post('delete')
  @HttpCode(200)
  async remove(
    @Body(new ZodPipe(CpPostsDelete)) b: z.output<typeof CpPostsDelete>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.posts.remove(p.id, b.ids);
    await this.log(req, 'deleted', { metadata: { ids: b.ids, deleted: r.deleted } });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Post('media')
  @HttpCode(200)
  startMedia(
    @Body(new ZodPipe(CpMediaStart)) b: z.output<typeof CpMediaStart>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.posts.startMedia(p.id, b);
  }
  /** One part of a file, under 1 MB, passed on as it is. A long video has more than a hundred of them. */
  @RequirePermissions('connect.manage')
  @Throttle({ default: { limit: 1500, ttl: 60_000 } })
  @Post('media/:id/pieces/:n')
  @HttpCode(200)
  async piece(
    @Param('id', Id) id: string,
    @Param('n', Piece) n: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.posts.putPiece(p.id, id, n, await bytesOf(req));
    return {};
  }
  @RequirePermissions('connect.manage')
  @Post('media/:id/finish')
  @HttpCode(200)
  finish(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal) {
    return this.posts.finishMedia(p.id, id);
  }
  @RequirePermissions('connect.read')
  @Get('media/:id')
  async media(
    @Param('id', Id) id: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const range = /^bytes=\d*-\d*$/.exec(req.headers.range ?? '')?.[0];
    const f = await this.posts.media(p.id, id, range);
    res.status(f.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = f.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.setHeader('cache-control', 'private, no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    if (!f.body) return void res.end();
    const body = Readable.fromWeb(f.body as never);
    body.on('error', () => res.destroy());
    res.on('close', () => body.destroy());
    body.pipe(res);
  }

  @RequirePermissions('connect.manage')
  @Delete('comments/:id')
  async dropComment(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    await this.posts.dropComment(p.id, id);
    await this.log(req, 'comment_removed', { targetId: id });
    return {};
  }

  @RequirePermissions('connect.read')
  @Get(':id')
  get(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal) {
    return this.posts.get(p.id, id);
  }
  @RequirePermissions('connect.manage')
  @Put(':id')
  async edit(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CpPostSave)) b: z.output<typeof CpPostSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.posts.save(p.id, id, b);
    await this.log(req, 'edited', { targetId: id, after: this.said(b, r.state) });
    return r;
  }
  @RequirePermissions('connect.manage')
  @Patch(':id')
  async change(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CpPostChange)) b: CpPostChange,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.posts.change(p.id, id, b);
    await this.log(req, 'changed', { targetId: id, after: b });
    return {};
  }
  /** What members wrote, with their names: every look is in the audit log. */
  @RequirePermissions('connect.manage')
  @Get(':id/comments')
  async comments(
    @Param('id', Id) id: string,
    @Query('before', new ZodPipe(CpId.optional())) before: string | undefined,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.posts.comments(p.id, id, before);
    await this.log(req, 'comments_read', { targetId: id, metadata: { shown: r.items.length } });
    return r;
  }
}

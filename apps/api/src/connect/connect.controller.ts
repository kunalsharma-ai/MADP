import {
  Body,
  Controller,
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
import { z } from 'zod';
import {
  CONNECT_MAX_FILE_BYTES,
  ConnectAutoBody,
  ConnectCommunitySave,
  ConnectConnectionSave,
  ConnectPanelSave,
  ConnectPeopleQuery,
  ConnectPlace,
  ConnectPostCreate,
  ConnectPostUpdate,
  ConnectReasonBody,
  ConnectReportAction,
  ConnectRulesSave,
  ConnectRunBody,
  ConnectSegmentSave,
  PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { hasOn } from '../auth/access.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Connect } from './connect.service.js';

const Id = new ZodPipe(z.string().regex(/^[a-f0-9]{24}$/i, 'an id'));
/** MADP's person id, or a member of MADP's own team. */
const PersonId = new ZodPipe(
  z.string().regex(/^(staff-)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'an id'),
);
const Panel = new ZodPipe(PanelCode);
const Segment = new ZodPipe(z.string().regex(/^[a-z0-9_-]{1,40}$/));
const PostsQuery = z.object({
  place: ConnectPlace,
  before: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
});
const ReportsQuery = z.object({ status: z.enum(['open', 'actioned', 'dismissed']).default('open') });
const AuditQuery = z.object({ before: z.iso.datetime().optional() });
const MediaBody = z.object({
  data: z
    .string()
    .min(4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'base64'),
});

/**
 * SampConnect, run from MADP with MADP's own roles; there is no other admin for it. Its people and content are
 * shared by all panels, so every route needs its permission on every brand. Changes and looks at people or reports are
 * audited here, and once more at SampConnect with the admin's id.
 */
@Controller('connect')
export class ConnectController {
  constructor(
    private readonly connect: Connect,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, extra: Partial<Parameters<AuditService['record']>[0]> = {}) {
    return this.audit.record({ ...AuditService.fromRequest(req), action, targetType: 'connect', ...extra });
  }

  @RequirePermissions('connect.read')
  @Get()
  async overview(@CurrentPrincipal() p: Principal) {
    const may = (x: 'connect.manage' | 'connect.publish' | 'connect.moderate') => hasOn(p, 'all', [x]);
    return {
      ...(await this.connect.overview(p.id)),
      can: {
        manage: may('connect.manage'),
        publish: may('connect.publish'),
        moderate: may('connect.moderate'),
      },
    };
  }

  @RequirePermissions('connect.manage')
  @Put('connection')
  async connection(
    @Body(new ZodPipe(ConnectConnectionSave)) body: ConnectConnectionSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after, panels } = await this.connect.saveConnection(body, p.id);
    await this.log(req, 'connect.connection', { before, after, reason: body.reason, metadata: { panels } });
    const problems = Object.entries(panels).filter(([, x]) => x);
    return {
      panels,
      problem: problems.length ? problems.map(([k, x]) => `${k.toUpperCase()}: ${x}`).join(' · ') : null,
    };
  }

  @RequirePermissions('connect.manage')
  @Patch('rules')
  async rules(
    @Body(new ZodPipe(ConnectRulesSave)) { reason, ...patch }: ConnectRulesSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { rules, before, after, panels } = await this.connect.saveRules(patch, p.id);
    await this.log(req, 'connect.rules', { before, after, reason });
    return { rules, panels };
  }

  @RequirePermissions('connect.manage')
  @Put('segments/:key')
  async segment(
    @Param('key', Segment) key: string,
    @Body(new ZodPipe(ConnectSegmentSave)) body: ConnectSegmentSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after, panels } = await this.connect.saveSegment(key, body, p.id);
    await this.log(req, 'connect.segment', { targetId: key, before, after, reason: body.reason });
    return { panels };
  }

  @RequirePermissions('connect.manage')
  @Put('panels/:panel')
  async panel(
    @Param('panel', Panel) panel: PanelCode,
    @Body(new ZodPipe(ConnectPanelSave)) body: ConnectPanelSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after, problem } = await this.connect.savePanel(panel, body, p.id);
    await this.log(req, 'connect.panel', {
      panel,
      targetId: panel,
      before,
      after,
      reason: body.reason,
      metadata: { panelProblem: problem },
    });
    return { problem };
  }

  @RequirePermissions('connect.manage')
  @Post('panels/:panel/key')
  @HttpCode(200)
  async panelKey(
    @Param('panel', Panel) panel: PanelCode,
    @Body(new ZodPipe(ConnectReasonBody)) { reason }: { reason: string },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.renewKey(panel, p.id);
    await this.log(req, 'connect.panel_key', {
      panel,
      targetId: panel,
      reason,
      metadata: { panelProblem: r.problem },
    });
    return r;
  }

  @RequirePermissions('connect.manage')
  @Put('auto')
  async auto(
    @Body(new ZodPipe(ConnectAutoBody)) body: z.infer<typeof ConnectAutoBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    await this.log(req, 'connect.auto', {
      ...(await this.connect.setAuto(body.on, p.id)),
      reason: body.reason,
    });
    return { ok: true };
  }

  /** Counts what would happen, or makes the accounts. Goes on in the background; the overview shows the progress. */
  @RequirePermissions('connect.manage')
  @Post('runs')
  @HttpCode(202)
  async run(
    @Body(new ZodPipe(ConnectRunBody)) body: ConnectRunBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { id } = await this.connect.start(body.kind, p.id);
    await this.log(req, `connect.run.${body.kind}`, { targetId: id, reason: body.reason });
    return { id };
  }

  /** Clears the waiting time of failed people and starts a run. */
  @RequirePermissions('connect.manage')
  @Post('retry')
  @HttpCode(202)
  async retry(
    @Body(new ZodPipe(ConnectReasonBody)) { reason }: { reason: string },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const failed = await this.connect.retryFailed();
    const { id } = await this.connect.start('provision', p.id);
    await this.log(req, 'connect.run.retry', { targetId: id, reason, metadata: { failed } });
    return { id, failed };
  }

  @RequirePermissions('connect.read')
  @Get('people')
  async people(@Query(new ZodPipe(ConnectPeopleQuery)) q: ConnectPeopleQuery, @Req() req: Request) {
    const r = await this.connect.people(q);
    await this.log(req, 'connect.people.read', {
      metadata: { show: q.show, searched: Boolean(q.q), page: q.page, total: r.total },
    });
    return r;
  }

  @RequirePermissions('connect.moderate')
  @Post('people/:id/suspend')
  @HttpCode(200)
  async suspend(
    @Param('id', PersonId) id: string,
    @Body(new ZodPipe(ConnectReasonBody)) { reason }: { reason: string },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.setSuspended(id, reason, p.id);
    await this.log(req, 'connect.person.suspend', {
      targetType: 'master_person',
      targetId: id,
      reason,
      after: r,
    });
    return r;
  }

  @RequirePermissions('connect.moderate')
  @Post('people/:id/restore')
  @HttpCode(200)
  async restore(
    @Param('id', PersonId) id: string,
    @Body(new ZodPipe(ConnectReasonBody)) { reason }: { reason: string },
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.setSuspended(id, null, p.id);
    await this.log(req, 'connect.person.restore', {
      targetType: 'master_person',
      targetId: id,
      reason,
      after: r,
    });
    return r;
  }

  // ---- Publish, Vibe questions, Communities ----
  @RequirePermissions('connect.read')
  @Get('posts')
  posts(@Query(new ZodPipe(PostsQuery)) q: z.infer<typeof PostsQuery>, @CurrentPrincipal() p: Principal) {
    return this.connect.posts(p.id, q.place, q.before);
  }

  @RequirePermissions('connect.publish')
  @Post('posts')
  async createPost(
    @Body(new ZodPipe(ConnectPostCreate)) body: ConnectPostCreate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.createPost(p.id, body);
    await this.log(req, 'connect.post.create', {
      targetId: r.postId,
      after: { place: r.place, title: r.title, status: r.status, audience: r.audience },
    });
    return r;
  }

  @RequirePermissions('connect.publish')
  @Patch('posts/:id')
  async updatePost(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ConnectPostUpdate)) body: ConnectPostUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.updatePost(p.id, id, body);
    await this.log(req, 'connect.post.update', {
      targetId: id,
      after: { fields: Object.keys(body), title: r.title, status: r.status, audience: r.audience },
    });
    return r;
  }

  /** One picture or MP4, up to 1 MB. SampConnect looks at the bytes themselves, not at the name. */
  @RequirePermissions('connect.publish')
  @Post('media')
  async media(
    @Body(new ZodPipe(MediaBody)) body: z.infer<typeof MediaBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const bytes = Buffer.from(body.data, 'base64');
    if (bytes.length > CONNECT_MAX_FILE_BYTES) throw new PayloadTooLargeException('Files can be up to 1 MB');
    const r = await this.connect.addMedia(p.id, bytes);
    await this.log(req, 'connect.media.add', { targetId: r.mediaId, metadata: { bytes: bytes.length } });
    return r;
  }

  /** A post's picture or video for MADP's own screens, which load nothing from other sites. */
  @RequirePermissions('connect.read')
  @Get('media/:key')
  async openMedia(
    @Param('key', new ZodPipe(z.string().regex(/^[A-Za-z0-9_-]{10,64}$/))) key: string,
    @Res() res: Response,
  ) {
    const m = await this.connect.openMedia(key);
    res
      .set('content-type', m.type)
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, max-age=3600')
      .end(m.bytes);
  }

  @RequirePermissions('connect.read')
  @Get('communities')
  communities(@CurrentPrincipal() p: Principal) {
    return this.connect.communities(p.id);
  }

  @RequirePermissions('connect.publish')
  @Post('communities')
  async createCommunity(
    @Body(new ZodPipe(ConnectCommunitySave)) body: ConnectCommunitySave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.saveCommunity(p.id, null, body);
    await this.log(req, 'connect.community.create', { targetId: r.communityId, after: body });
    return r;
  }

  @RequirePermissions('connect.publish')
  @Put('communities/:id')
  async updateCommunity(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ConnectCommunitySave)) body: ConnectCommunitySave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.saveCommunity(p.id, id, body);
    await this.log(req, 'connect.community.update', { targetId: id, after: body });
    return r;
  }

  // ---- Moderation, log, numbers ----
  /** Reports show what members wrote and who they are, so each look is audited. */
  @RequirePermissions('connect.moderate')
  @Get('reports')
  async reports(
    @Query(new ZodPipe(ReportsQuery)) q: z.infer<typeof ReportsQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.reports(p.id, q.status);
    await this.log(req, 'connect.reports.read', { metadata: { status: q.status, count: r.reports.length } });
    return r;
  }

  @RequirePermissions('connect.moderate')
  @Post('reports/:id/action')
  @HttpCode(200)
  async act(
    @Param('id', new ZodPipe(z.string().regex(/^[A-Za-z0-9_-]{8,64}$/))) id: string,
    @Body(new ZodPipe(ConnectReportAction)) body: ConnectReportAction,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.connect.actOnReport(p.id, id, body);
    await this.log(req, `connect.report.${body.action}`, { targetId: id, reason: body.note });
    return r;
  }

  @RequirePermissions('connect.read', 'audit.read')
  @Get('audit')
  auditLog(@Query(new ZodPipe(AuditQuery)) q: z.infer<typeof AuditQuery>, @CurrentPrincipal() p: Principal) {
    return this.connect.auditLog(p.id, q.before);
  }

  @RequirePermissions('connect.read')
  @Get('analytics')
  analytics(@CurrentPrincipal() p: Principal) {
    return this.connect.analytics(p.id);
  }

  /** SampConnect for MADP's own team: any signed-in admin, as themselves. Publishers may hold official live sessions. */
  @Post('open')
  @HttpCode(200)
  async open(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.connect.openForStaff(p.id, hasOn(p, 'all', ['connect.publish']));
    await this.log(req, 'connect.open');
    return { url: r.url };
  }
}

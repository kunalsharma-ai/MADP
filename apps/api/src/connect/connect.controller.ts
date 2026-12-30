import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import {
  ConnectAutoBody,
  ConnectConnectionSave,
  ConnectGamesSave,
  ConnectLiveSave,
  ConnectNotificationsSave,
  ConnectPanelSave,
  ConnectPeopleQuery,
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

/** MADP's person id, or a member of MADP's own team. */
const PersonId = new ZodPipe(
  z.string().regex(/^(staff-)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'an id'),
);
const Panel = new ZodPipe(PanelCode);
const Segment = new ZodPipe(z.string().regex(/^[a-z0-9_-]{1,40}$/));
const ReportsQuery = z.object({ status: z.enum(['open', 'actioned', 'dismissed']).default('open') });
const AuditQuery = z.object({ before: z.iso.datetime().optional() });
const ReportId = new ZodPipe(z.string().regex(/^[A-Za-z0-9_-]{8,64}$/));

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
    const may = (x: 'connect.manage' | 'connect.moderate') => hasOn(p, 'all', [x]);
    return {
      ...(await this.connect.overview(p.id)),
      can: {
        manage: may('connect.manage'),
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

  /** Games, streaks and rankings only, for admins who may not change the other rules. */
  @RequirePermissions('connect.manage')
  @Put('games')
  async games(
    @Body(new ZodPipe(ConnectGamesSave)) { reason, ...body }: ConnectGamesSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after, panels } = await this.connect.saveGames(body, p.id);
    await this.log(req, 'connect.rules', { before, after, reason });
    return { panels };
  }

  /** Who is online: on or off, and what holds for members who chose nothing. */
  @RequirePermissions('connect.manage')
  @Put('live-now')
  async live(
    @Body(new ZodPipe(ConnectLiveSave)) { reason, ...body }: ConnectLiveSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after } = await this.connect.saveLive(body, p.id);
    await this.log(req, 'connect.live', { before, after, reason });
    return after;
  }

  @RequirePermissions('connect.read')
  @Get('notifications')
  notifications(@CurrentPrincipal() p: Principal) {
    return this.connect.notifications(p.id);
  }

  @RequirePermissions('connect.manage')
  @Put('notifications')
  async saveNotifications(
    @Body(new ZodPipe(ConnectNotificationsSave)) { reason, ...rules }: ConnectNotificationsSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after } = await this.connect.saveNotifications(rules, p.id);
    await this.log(req, 'connect.notifications', { before, after, reason });
    return { rules: after };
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

  /** The photo or video of a reported status. It is shown here and kept nowhere. */
  @RequirePermissions('connect.moderate')
  @Get('reports/:id/media')
  async reportMedia(
    @Param('id', ReportId) id: string,
    @Query(new ZodPipe(ReportsQuery)) q: z.infer<typeof ReportsQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const f = await this.connect.reportMedia(p.id, id, q.status);
    await this.log(req, 'connect.report.media', { targetId: id });
    res
      .set('content-type', f.type)
      .set('content-disposition', 'inline')
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, no-store')
      .end(f.bytes);
  }

  @RequirePermissions('connect.moderate')
  @Post('reports/:id/action')
  @HttpCode(200)
  async act(
    @Param('id', ReportId) id: string,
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

  /** SampConnect for MADP's own team: any signed-in admin, as themselves. */
  @Post('open')
  @HttpCode(200)
  async open(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.connect.openForStaff(p.id);
    await this.log(req, 'connect.open');
    return { url: r.url };
  }
}

import { Body, Controller, Get, NotFoundException, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import {
  SocialRewardDecision,
  SocialRewardList,
  SocialRewardSettingsSave,
  type BrandSelection,
  type PanelCode,
  type SocialRewardSettings,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { hasOn } from '../auth/access.js';
import type { Principal } from '../auth/auth.types.js';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PanelAdminService } from './panel-admin.service.js';
import { readShot, SHOT_NOTE, SHOT_TIMEOUT_MS } from './social-follows.controller.js';
import { SocialRewards, type PanelPage } from './social-rewards.service.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');

/**
 * The Social Media Rewards screen (contract 1.18.0): settings, the review queue and the history of every submission.
 * Links, account names and screenshots are members' personal data, so every look at them is audited. The rules are in
 * social-rewards.service.ts. A panel build without 1.18.0 answers 501 before anything is sent.
 */
@Controller('panel/social-rewards')
@BrandScoped()
export class SocialRewardsController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly rewards: SocialRewards,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, brand: PanelCode, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType: 'social_reward',
      targetId,
      ...extra,
    });
  }

  @RequirePermissions('members.read')
  @Get('settings')
  async settings(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    const r = await this.panel.call<SocialRewardSettings>(brand, p.id, 'GET', R.socialRewardSettings);
    return { ...r, canEdit: hasOn(p, brand, ['points.adjust']) };
  }

  /** Points, switches, official accounts, pop-up and the launch switch, saved together with a reason. */
  @RequirePermissions('points.adjust')
  @Put('settings')
  async save(
    @Body(new ZodPipe(SocialRewardSettingsSave)) body: SocialRewardSettingsSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const kept = ({
      live,
      activities,
      accounts,
      tag,
      waitDays,
      teensConfirmed,
      popup,
    }: SocialRewardSettings) => ({
      live,
      activities,
      accounts,
      tag,
      waitDays,
      teensConfirmed,
      popup,
    });
    const before = await this.panel.call<SocialRewardSettings>(brand, p.id, 'GET', R.socialRewardSettings);
    const after = await this.panel.call<SocialRewardSettings>(
      brand,
      p.id,
      'PUT',
      R.socialRewardSettings,
      undefined,
      body,
    );
    await this.log(req, brand, 'social_rewards.settings.update', brand, {
      reason: body.reason,
      before: kept(before),
      after: kept(after),
    });
    return { ...after, canEdit: true };
  }

  @RequirePermissions('members.read')
  @Get()
  async list(
    @Query(new ZodPipe(SocialRewardList)) q: SocialRewardList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<PanelPage>(brand, p.id, 'GET', R.socialRewards, { ...q });
    const rows = await this.rewards.remember(brand, r.items);
    await this.log(req, brand, 'social_rewards.queue.view', undefined, {
      metadata: { status: q.status, member: q.member ?? null, page: r.page, total: r.total },
    });
    return {
      ...r,
      items: r.items.map((x) => this.rewards.view(x, rows.get(x.id))),
      fourEyesAt: await this.rewards.fourEyesAt(brand),
    };
  }

  @RequirePermissions('members.read')
  @Get(':id')
  async get(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { item, row, screenshot, memberCounts, log } = await this.rewards.read(brand, p.id, id);
    const { state } = readShot(item.hasScreenshot, screenshot);
    await this.log(req, brand, 'social_reward.view', id, { metadata: { member: item.member.id } });
    return {
      ...this.rewards.view(item, row),
      log,
      memberCounts,
      matches: await this.rewards.matches(row),
      shotState: state,
      shotNote: state === 'ok' ? null : SHOT_NOTE[state],
      fourEyesAt: await this.rewards.fourEyesAt(brand),
      canDecide: hasOn(p, brand, ['points.adjust']),
    };
  }

  /** The screenshot as an image: read from the panel by MADP's server, type checked from the bytes, 5 MB at most. */
  @RequirePermissions('members.read')
  @Get(':id/screenshot')
  async screenshot(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const brand = b as PanelCode;
    const { item, screenshot } = await this.rewards.read(brand, p.id, id, SHOT_TIMEOUT_MS);
    const shot = readShot(item.hasScreenshot, screenshot);
    await this.log(req, brand, 'social_reward.view', id, {
      metadata: { member: item.member.id, file: true, screenshot: shot.state },
    });
    if (shot.state !== 'ok')
      throw new NotFoundException({ code: `screenshot_${shot.state}`, message: SHOT_NOTE[shot.state] });
    res.setHeader('content-type', shot.type!);
    res.setHeader('content-length', String(shot.bytes!.length));
    res.setHeader(
      'content-disposition',
      `inline; filename="social-reward-${id}.${shot.type!.split('/')[1]}"`,
    );
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('cache-control', 'private, max-age=300');
    res.setHeader('content-security-policy', "default-src 'none'");
    res.end(shot.bytes);
  }

  /** Asks the platform again whether the post is public. */
  @RequirePermissions('members.read')
  @Post(':id/check-link')
  async checkLink(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { item, row } = await this.rewards.read(brand, p.id, id);
    const state = await this.rewards.checkLink(row, item.url);
    await this.log(req, brand, 'social_reward.check_link', id, { metadata: { state } });
    return { state };
  }

  @RequirePermissions('points.adjust')
  @Post(':id/decision')
  async decide(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(SocialRewardDecision)) body: SocialRewardDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { firstApprover, ...r } = await this.rewards.decide(brand, id, body, p.id);
    await this.log(
      req,
      brand,
      r.awaitingSecondAdmin ? 'social_reward.approve.requested' : `social_reward.${body.decision}`,
      id,
      {
        reason: body.reason,
        before: r.before,
        after: r.after,
        metadata: {
          member: r.member,
          points: r.points,
          transactionId: r.transactionId,
          ...(firstApprover ? { requestedBy: firstApprover.by, requestReason: firstApprover.reason } : {}),
        },
      },
    );
    return r;
  }
}

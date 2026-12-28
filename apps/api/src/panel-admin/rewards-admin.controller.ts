import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  HttpCode,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import {
  CatalogueCreate,
  CatalogueUpdate,
  DataRequestDecision,
  DataRequestCarryOut,
  AccountActionList,
  AccountActionStep,
  DataRequestList,
  DrawAction,
  DrawCreate,
  IdeaDecision,
  OfferCreate,
  RedemptionDecision,
  RedemptionList,
  StoryCreate,
  StoryUpdate,
  PrizeMachineSave,
  SwitchKey,
  SwitchScope,
  SwitchSegment,
  SwitchSet,
  TaskCreate,
  TaskUpdate,
  TeenGraduate,
  TeenList,
  TeenReason,
  TeenPipelineQuery,
  TeenRegistrationAction,
  TeenGuardianEmailChange,
  type TeenGuardianEmailResult,
  type BrandSelection,
  type PanelCode,
  type PrizeMachineList,
  type PrizeMachineView,
  type SwitchBoard,
  GuardianReveal,
  type RevealedValue,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { Database } from '../db/database.js';
import { brandSettings } from '../db/schema.js';
import { PanelAdminService } from './panel-admin.service.js';
import { PanelCopy } from './panel-copy.js';
import { AccountActions } from './account-actions.js';
import { GuardianReminders, failReason } from './guardian-reminders.js';
import { panelLacksRoute } from './member-copy.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');
const Key = z.string().regex(/^[a-z0-9-]{2,60}$/, 'a catalogue key');
type Extra = Partial<Parameters<AuditService['record']>[0]>;
type Redemption = {
  id: string;
  reference: string;
  points: number;
  status: string;
  member: { id: string; teen: boolean } | null;
  history?: { status: string; by: string }[];
};

/** Holds the Super Admin role on this brand (a grant for every brand counts). */
export function isSuperAdminOn(p: Principal, brand: PanelCode) {
  return p.grants.some((g) => g.role === 'super_admin' && (g.brands === null || g.brands.includes(brand)));
}

/**
 * Feature switches, rewards, engagement, the Teen Panel and data requests (super admin spec, step 4) for the brand
 * picked in the switcher. Money, legal and e-mail switches are flipped by Super Admin only, always with a reason.
 */
@Controller('panel')
@BrandScoped()
export class RewardsAdminController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly copy: PanelCopy,
    private readonly accounts: AccountActions,
    private readonly guardian: GuardianReminders,
  ) {}

  private log(
    req: Request,
    brand: PanelCode,
    action: string,
    targetType: string,
    targetId?: string,
    extra: Extra = {},
  ) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType,
      targetId,
      ...extra,
    });
  }

  private async deny(
    req: Request,
    brand: PanelCode,
    targetType: string,
    id: string | undefined,
    missing: string[],
    msg: string,
  ): Promise<never> {
    await this.log(req, brand, 'authz.denied', targetType, id, { outcome: 'denied', metadata: { missing } });
    throw new ForbiddenException(msg);
  }

  // ---- switches ---------------------------------------------------------------------------------------------------
  @RequirePermissions('switches.read')
  @Get('switches')
  async switches(
    @Query(new ZodPipe(SwitchScope)) scope: SwitchScope,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    const brand = b as PanelCode;
    // with a scope, `effective` and `value` are what a member in that segment and country gets
    const board = await this.panel.call<SwitchBoard>(brand, p.id, 'GET', R.switches, scope);
    return { ...board, canFlip: hasOn(p, brand, ['switches.flip']) && isSuperAdminOn(p, brand) };
  }

  @RequirePermissions('switches.flip')
  @Put('switches/:key')
  async flip(
    @Param('key', new ZodPipe(SwitchKey)) key: SwitchKey,
    @Body(new ZodPipe(SwitchSet)) body: SwitchSet,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // the permission can be given to a custom role, but the spec keeps the switches with Super Admin
    if (!isSuperAdminOn(p, brand))
      await this.deny(
        req,
        brand,
        'switch',
        key,
        ['role:super_admin'],
        'Only Super Admin can change switches',
      );
    if (key === 'kill' && (body.segment || body.country))
      throw new BadRequestException('The kill switch is for the whole brand');
    const r = await this.panel.call<{
      key: string;
      segment: string | null;
      country: string | null;
      before: { on: boolean; value: number | null } | boolean | null;
      on: boolean | null;
      value: number | null;
      board: SwitchBoard;
    }>(brand, p.id, 'PUT', R.switch(key), undefined, body);
    const scope = { segment: body.segment ?? null, country: body.country ?? null };
    const before =
      r.before !== null && typeof r.before === 'object' ? r.before : { on: r.before, value: null };
    await this.log(
      req,
      brand,
      key === 'kill' ? 'switch.kill' : body.on === null ? 'switch.scope.remove' : 'switch.flip',
      'switch',
      key,
      {
        before: { ...before, ...scope },
        after: { on: r.on, value: r.value ?? null, ...scope },
        reason: body.reason,
      },
    );
    return r;
  }

  // ---- catalogue --------------------------------------------------------------------------------------------------
  @RequirePermissions('rewards.manage')
  @Get('rewards/catalogue')
  catalogue(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.catalogue);
  }

  @RequirePermissions('rewards.manage')
  @Post('rewards/catalogue')
  async createItem(
    @Body(new ZodPipe(CatalogueCreate)) body: CatalogueCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ key: string; points: number }>(
      brand,
      p.id,
      'POST',
      R.catalogue,
      undefined,
      body,
    );
    await this.log(req, brand, 'rewards.catalogue.create', 'catalogue_item', r.key, { after: r });
    return r;
  }

  @RequirePermissions('rewards.manage')
  @Put('rewards/catalogue/:key')
  async updateItem(
    @Param('key', new ZodPipe(Key)) key: string,
    @Body(new ZodPipe(CatalogueUpdate)) body: CatalogueUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...change } = body;
    const r = await this.panel.call<{ before: Record<string, unknown>; item: Record<string, unknown> }>(
      brand,
      p.id,
      'PUT',
      R.catalogueItem(key),
      undefined,
      change,
    );
    await this.log(req, brand, 'rewards.catalogue.update', 'catalogue_item', key, {
      before: r.before,
      after: r.item,
      reason,
    });
    return r;
  }

  // ---- redemptions ------------------------------------------------------------------------------------------------
  @RequirePermissions('redemptions.manage')
  @Get('redemptions')
  async redemptions(
    @Query(new ZodPipe(RedemptionList)) q: RedemptionList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel
      .call<{ items: Redemption[] }>(brand, p.id, 'GET', R.redemptions, q)
      .catch(async (e: unknown) => {
        // A panel without the redemption admin routes: show the redeemed points MADP has synced, read-only.
        if (panelLacksRoute(e))
          return (await this.copy.redemptions(brand, q)) as unknown as { items: Redemption[] };
        throw e;
      });
    const teens = hasOn(p, brand, ['teen.read']);
    const items = teens ? r.items : r.items.filter((x) => !x.member?.teen);
    await this.log(req, brand, 'redemptions.search', 'redemption', undefined, {
      metadata: { status: q.status ?? null, shown: items.length },
    });
    return { ...r, items, teensHidden: !teens };
  }

  private async redemption(p: Principal, brand: PanelCode, id: string, req: Request) {
    const r = await this.panel.call<Redemption & Record<string, unknown>>(
      brand,
      p.id,
      'GET',
      R.redemption(id),
    );
    if (r.member?.teen && !hasOn(p, brand, ['teen.read']))
      await this.deny(
        req,
        brand,
        'redemption',
        id,
        ['teen.read'],
        'Teen requests need the teen.read permission',
      );
    return r;
  }

  @RequirePermissions('redemptions.manage')
  @Get('redemptions/:id')
  async getRedemption(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.redemption(p, brand, id, req);
    await this.log(req, brand, 'redemption.view', 'redemption', id, { metadata: { reference: r.reference } });
    return r;
  }

  /**
   * Approve, reject or mark paid. Marking paid needs payouts.approve; at or above the brand's four-eyes amount the
   * admin who approved can't also mark it paid. The panel refuses approve and paid while the money switch is off.
   */
  @RequirePermissions('redemptions.manage')
  @Post('redemptions/:id/decision')
  async decide(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(RedemptionDecision)) body: RedemptionDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const cur = await this.redemption(p, brand, id, req);
    if (body.status === 'fulfilled') {
      if (!hasOn(p, brand, ['payouts.approve']))
        await this.deny(
          req,
          brand,
          'redemption',
          id,
          ['payouts.approve'],
          'Marking a payout as paid needs payouts.approve',
        );
      const row = await this.database.db.query.brandSettings.findFirst({
        where: eq(brandSettings.panel, brand),
      });
      const limit = row?.fourEyesPoints ?? 50_000;
      const approver = [...(cur.history ?? [])].reverse().find((h) => h.status === 'approved')?.by;
      if (cur.points >= limit && approver === `madp:${p.id}`)
        await this.deny(
          req,
          brand,
          'redemption',
          id,
          ['four_eyes'],
          `At ${limit} points or more, a second admin marks it paid`,
        );
    }
    const r = await this.panel.call<{ before: string; after: string; pointsReturned: number }>(
      brand,
      p.id,
      'POST',
      R.redemptionDecision(id),
      undefined,
      body,
    );
    await this.log(req, brand, `redemption.${body.status}`, 'redemption', id, {
      before: { status: r.before },
      after: { status: r.after },
      reason: body.reason,
      metadata: { reference: cur.reference, points: cur.points, pointsReturned: r.pointsReturned },
    });
    return r;
  }

  // ---- draws and offers -------------------------------------------------------------------------------------------
  @RequirePermissions('rewards.manage')
  @Get('draws')
  draws(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.draws);
  }

  @RequirePermissions('rewards.manage')
  @Post('draws')
  async createDraw(
    @Body(new ZodPipe(DrawCreate)) body: DrawCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ id: string }>(brand, p.id, 'POST', R.draws, undefined, body);
    await this.log(req, brand, 'draw.create', 'draw', r.id, { after: r });
    return r;
  }

  @RequirePermissions('rewards.manage')
  @Post('draws/:id/run')
  runDraw(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(DrawAction)) body: DrawAction,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.drawAction('run', id, body, b as PanelCode, p, req);
  }

  @RequirePermissions('rewards.manage')
  @Post('draws/:id/cancel')
  cancelDraw(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(DrawAction)) body: DrawAction,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.drawAction('cancel', id, body, b as PanelCode, p, req);
  }

  private async drawAction(
    action: 'run' | 'cancel',
    id: string,
    body: DrawAction,
    brand: PanelCode,
    p: Principal,
    req: Request,
  ) {
    const r = await this.panel.call<Record<string, unknown>>(
      brand,
      p.id,
      'POST',
      action === 'run' ? R.drawRun(id) : R.drawCancel(id),
    );
    // winners are member ids: kept in the panel, the audit records how many
    await this.log(req, brand, `draw.${action}`, 'draw', id, {
      reason: body.reason,
      metadata: {
        status: r.status,
        entries: r.entries ?? null,
        winners: Array.isArray(r.winners) ? r.winners.length : null,
      },
    });
    return r;
  }

  @RequirePermissions('rewards.manage')
  @Get('offers')
  offers(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.offers);
  }

  @RequirePermissions('rewards.manage')
  @Post('offers')
  async createOffer(
    @Body(new ZodPipe(OfferCreate)) body: OfferCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...offer } = body;
    const r = await this.panel.call<{ id: string }>(brand, p.id, 'POST', R.offers, undefined, offer);
    await this.log(req, brand, 'offer.create', 'offer', r.id, { after: r, reason });
    return r;
  }

  @RequirePermissions('rewards.manage')
  @Post('offers/:id/end')
  async endOffer(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(DrawAction)) body: DrawAction,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call(brand, p.id, 'POST', R.offerEnd(id));
    await this.log(req, brand, 'offer.end', 'offer', id, { reason: body.reason });
    return r;
  }

  // ---- prize machines (MFR#56) -----------------------------------------------------------------------------------
  /** One machine per segment. What members see also needs the prize_machines legal switch (Super Admin). */
  @RequirePermissions('rewards.manage')
  @Get('prize-machines')
  async prizeMachines(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    const r = await this.panel.call<PrizeMachineList>(brand, p.id, 'GET', R.prizeMachines);
    return { ...r, canFlip: hasOn(p, brand, ['switches.flip']) && isSuperAdminOn(p, brand) };
  }

  @RequirePermissions('rewards.manage')
  @Put('prize-machines/:segment')
  async savePrizeMachine(
    @Param('segment', new ZodPipe(SwitchSegment)) segment: SwitchSegment,
    @Body(new ZodPipe(PrizeMachineSave)) body: PrizeMachineSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // the panel refuses these too; checked here so the console says it before a round trip
    if (segment === 'teen' && body.prizes.some((x) => x.kind === 'points'))
      throw new BadRequestException('Teen prizes are never points or money');
    const r = await this.panel.call<{ before: PrizeMachineView | null; machine: PrizeMachineView }>(
      brand,
      p.id,
      'PUT',
      R.prizeMachine(segment),
      undefined,
      body,
    );
    const pick = (m: PrizeMachineView | null) =>
      m && {
        title: m.title,
        status: m.status,
        dailyPlays: m.dailyPlays,
        countries: m.countries,
        prizes: m.prizes.map((x) => ({ label: x.label, kind: x.kind, points: x.points, weight: x.weight })),
      };
    await this.log(req, brand, 'prize_machine.save', 'prize_machine', segment, {
      before: pick(r.before),
      after: pick(r.machine),
      reason: body.reason,
    });
    return r;
  }

  /** Recent plays: member ids only, no names. Audited as a read of member activity. */
  @RequirePermissions('rewards.manage')
  @Get('prize-machines/:segment/plays')
  async prizeMachinePlays(
    @Param('segment', new ZodPipe(SwitchSegment)) segment: SwitchSegment,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ items: unknown[] }>(brand, p.id, 'GET', R.prizeMachinePlays(segment), {
      limit: 50,
    });
    await this.log(req, brand, 'prize_machine.plays.view', 'prize_machine', segment, {
      metadata: { shown: r.items.length },
    });
    return r;
  }

  // ---- engagement -------------------------------------------------------------------------------------------------
  @RequirePermissions('content.manage')
  @Get('engagement/tasks')
  tasks(
    @Query('kind') kind: string | undefined,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.tasks, kind ? { kind } : undefined);
  }

  @RequirePermissions('content.manage')
  @Post('engagement/tasks')
  async createTask(
    @Body(new ZodPipe(TaskCreate)) body: TaskCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ id: string }>(brand, p.id, 'POST', R.tasks, undefined, body);
    await this.log(req, brand, 'engagement.task.create', 'task', r.id, { after: r });
    return r;
  }

  @RequirePermissions('content.manage')
  @Put('engagement/tasks/:id')
  async updateTask(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TaskUpdate)) body: TaskUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Record<string, unknown>>(brand, p.id, 'PUT', R.task(id), undefined, body);
    await this.log(req, brand, 'engagement.task.update', 'task', id, { after: r });
    return r;
  }

  /** Teen ideas are a teen's own words: reading and moderating them needs teen.review. */
  @RequirePermissions('content.manage', 'teen.review')
  @Get('engagement/ideas')
  async ideas(
    @Query('status') status: string | undefined,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<unknown[]>(
      brand,
      p.id,
      'GET',
      R.ideas,
      status === 'all' ? { status } : undefined,
    );
    await this.log(req, brand, 'engagement.ideas.view', 'task_entry', undefined, {
      metadata: { shown: r.length },
    });
    return r;
  }

  @RequirePermissions('content.manage', 'teen.review')
  @Post('engagement/ideas/:id')
  async moderate(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(IdeaDecision)) body: IdeaDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call(brand, p.id, 'POST', R.idea(id), undefined, body);
    await this.log(req, brand, `engagement.idea.${body.status}`, 'task_entry', id, {
      after: { status: body.status },
    });
    return r;
  }

  @RequirePermissions('content.manage')
  @Get('engagement/stories')
  stories(
    @Query('type') type: string | undefined,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.stories, type ? { type } : undefined);
  }

  @RequirePermissions('content.manage')
  @Post('engagement/stories')
  async createStory(
    @Body(new ZodPipe(StoryCreate)) body: StoryCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ id: string }>(brand, p.id, 'POST', R.stories, undefined, body);
    await this.log(req, brand, 'engagement.story.create', 'story', r.id, {
      after: { title: body.title, type: body.type },
    });
    return r;
  }

  @RequirePermissions('content.manage')
  @Put('engagement/stories/:id')
  async updateStory(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(StoryUpdate)) body: StoryUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ published: boolean }>(brand, p.id, 'PUT', R.story(id), undefined, body);
    await this.log(
      req,
      brand,
      body.published !== undefined
        ? body.published
          ? 'engagement.story.publish'
          : 'engagement.story.unpublish'
        : 'engagement.story.update',
      'story',
      id,
      { after: { published: r.published } },
    );
    return r;
  }

  @RequirePermissions('content.manage')
  @Get('engagement/streaks')
  streaks(
    @Query('days') days: string | undefined,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel
      .call(b as PanelCode, p.id, 'GET', R.streaks, days ? { days } : undefined)
      .catch((e: unknown) => {
        if (panelLacksRoute(e)) return this.copy.streaks(b as PanelCode, days);
        throw e;
      });
  }

  // ---- Teen Panel -------------------------------------------------------------------------------------------------
  @RequirePermissions('teen.read')
  @Get('teens')
  async teens(
    @Query(new ZodPipe(TeenList)) q: TeenList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // The panel's Teen list when it serves one. A panel without the route (T2O, MHO), or one that lists nobody while
    // MADP holds synced teens (teens on an older category such as "minor" are not on MFR's list), is answered from
    // MADP's synced copy, read-only.
    let r = await this.panel
      .call<{ total: number; due: number; source?: string }>(brand, p.id, 'GET', R.teens, q)
      .catch((e: unknown) => {
        if (panelLacksRoute(e)) return null;
        throw e;
      });
    if (!r || (r.total === 0 && !q.stage && (await this.copy.teenCount(brand)) > 0)) {
      const copy = await this.copy.teens(brand, q);
      // a view the panel answered stays the panel's answer unless the copy really has someone on it
      if (!r || copy.total > 0) r = copy;
    }
    // every teen on the panel, for the tile shown on every view
    const everyTeen =
      q.turning18 === undefined && !q.stage
        ? r.total
        : r.source === 'madp_copy'
          ? await this.copy.teenCount(brand)
          : await this.panel
              .call<{ total: number }>(brand, p.id, 'GET', R.teens, {})
              .then(async (x) => (x.total === 0 ? this.copy.teenCount(brand) : x.total))
              .catch(() => null);
    await this.log(req, brand, 'teens.search', 'member', undefined, {
      metadata: {
        turning18: q.turning18 ?? null,
        stage: q.stage ?? null,
        total: r.total,
        source: r.source ?? 'panel',
      },
    });
    return { ...r, everyTeen };
  }

  /**
   * Registration pipeline: counts for the eleven statuses, a to-do summary and the open registrations, with filters
   * (link expiring, stuck for days, birth year, search). Guardian e-mails stay masked for everyone
   * until opened with a reason (Kunal, 28 Dec 2026).
   */
  @RequirePermissions('teen.read')
  @Get('teens/registrations')
  async teenPipeline(
    @Query(new ZodPipe(TeenPipelineQuery)) q: TeenPipelineQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ counts: Record<string, number>; items: unknown[] }>(
      brand,
      p.id,
      'GET',
      R.teenRegistrations,
      { ...q },
    );
    await this.log(req, brand, 'teens.registrations.search', 'teen_registration', undefined, {
      metadata: {
        status: q.status ?? 'open',
        shown: r.items.length,
        ...(q.expiring ? { expiring: q.expiring } : {}),
        ...(q.stuckDays ? { stuckDays: q.stuckDays } : {}),
      },
    });
    return {
      ...r,
      canReview: hasOn(p, brand, ['teen.review']),
      canOpenMember: hasOn(p, brand, ['members.read']),
      canUnmask: hasOn(p, brand, ['pii.view']),
      // typing a new guardian e-mail is personal data: teen.review and pii.view (contract 1.14.0)
      canChangeGuardianEmail: hasOn(p, brand, ['teen.review', 'pii.view']),
      guardianEmailOffered: this.panel.offers(brand, 'admin.teens.guardian_address'),
    };
  }

  /**
   * A new e-mail for the teen's parent or guardian, when the teen typed it wrong (contract 1.14.0,
   * admin.teens.guardian_address). Only while the registration waits for the guardian's first answer; the panel
   * stops the old link and sends a fresh invitation to the new address while its console e-mail switch is on.
   * Needs teen.review and pii.view, a reason; audited with masked addresses and the ticket number.
   */
  @RequirePermissions('teen.review', 'pii.view')
  @Put('teens/registrations/:id/guardian-email')
  async teenGuardianEmail(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TeenGuardianEmailChange)) body: TeenGuardianEmailChange,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { email, reason, ticketNo } = body;
    const r = await this.panel.call<TeenGuardianEmailResult>(
      brand,
      p.id,
      'PUT',
      R.teenGuardianEmail(id),
      undefined,
      { email, reason, ...(ticketNo ? { ticket_no: ticketNo } : {}) },
    );
    await this.log(req, brand, 'teen.registration.guardian_email', 'teen_registration', id, {
      before: r.before,
      after: r.after,
      reason,
      metadata: {
        reference: r.reference,
        status: r.status,
        linkSent: r.linkSent,
        ...(r.linkReason ? { linkReason: r.linkReason } : {}),
        ...(ticketNo ? { ticketNo } : {}),
      },
    });
    return r;
  }

  /**
   * The full guardian e-mail of one registration: pii.view and a reason, audited without the value. The panels have
   * no route for one registration, so its row is found in the list (same status, same teen first name first).
   */
  @RequirePermissions('teen.read', 'pii.view')
  @Post('teens/registrations/:id/reveal')
  @HttpCode(200)
  async revealGuardian(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(GuardianReveal)) body: GuardianReveal,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<RevealedValue> {
    const brand = b as PanelCode;
    // Logged before the value is fetched, so a failed call still shows the attempt.
    await this.log(req, brand, 'teens.registrations.unmask', 'teen_registration', id, {
      reason: body.reason,
      metadata: { fields: ['guardianEmail'], via: body.via },
    });
    const status = body.status ? { status: body.status } : {};
    const first = body.teen?.split(/\s+/)[0];
    for (const q of [...(first ? [{ ...status, q: first }] : []), status, { q: id }]) {
      const r = await this.panel.call<{ items?: { id: string; guardian?: { email?: string | null } }[] }>(
        brand,
        p.id,
        'GET',
        R.teenRegistrations,
        { ...q, full: 1 },
      );
      const row = (r.items ?? []).find((i) => i.id === id);
      if (row) return { value: row.guardian?.email || null };
    }
    throw new NotFoundException('This registration is not in the panel’s list any more. Reload the page.');
  }

  /** approve (manual review), cancel, renew (expired invitation) or remind (fresh guardian link by e-mail), each with a reason. */
  @RequirePermissions('teen.review')
  @Post('teens/registrations/:id/:action')
  async teenRegistrationAction(
    @Param('id', new ZodPipe(Id)) id: string,
    @Param('action', new ZodPipe(TeenRegistrationAction)) action: TeenRegistrationAction,
    @Body(new ZodPipe(TeenReason)) body: TeenReason,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // Remind and Renew make the panel e-mail the guardian itself: listed in Sending control's Queue and log too
    const mails = action === 'remind' || action === 'renew';
    const actor = { id: p.id, ip: req.ip ?? null };
    const who = mails ? await this.guardian.boardWho(brand, id, p.id) : { reference: null, toMasked: null };
    let r: { reference: string; status: string };
    try {
      r = await this.panel.call<{ reference: string; status: string }>(
        brand,
        p.id,
        'POST',
        R.teenRegistrationAction(id, action),
        undefined,
        body,
      );
    } catch (e) {
      // a panel without the action (501/404) sent nothing and there is no mail to list
      if (mails && !panelLacksRoute(e))
        await this.guardian.recordBoardAction(
          brand,
          id,
          action,
          { ok: false, error: failReason(e) },
          body.reason,
          actor,
          who,
        );
      throw e;
    }
    if (mails)
      await this.guardian.recordBoardAction(
        brand,
        id,
        action,
        { ok: true, reference: r.reference ?? null },
        body.reason,
        actor,
        who,
      );
    await this.log(req, brand, `teen.registration.${action}`, 'teen_registration', id, {
      after: { status: r.status },
      reason: body.reason,
      metadata: { reference: r.reference },
    });
    return r;
  }

  @RequirePermissions('teen.read')
  @Get('teens/:id')
  async teen(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call(brand, p.id, 'GET', R.teen(id));
    await this.log(req, brand, 'teen.view', 'member', id);
    return r;
  }

  @RequirePermissions('teen.review')
  @Post('teens/:id/revoke-links')
  async revoke(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TeenReason)) body: TeenReason,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ revoked: number }>(
      brand,
      p.id,
      'POST',
      R.teenRevokeLinks(id),
      undefined,
      body,
    );
    await this.log(req, brand, 'teen.guardian_links.revoke', 'member', id, {
      reason: body.reason,
      metadata: r,
    });
    return r;
  }

  /** Turning 18: a dry run shows what would change; the real move needs a reason and is audited. */
  @RequirePermissions('teen.review', 'segments.manage')
  @Post('teens/:id/graduate')
  async graduate(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TeenGraduate)) body: TeenGraduate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ dryRun: boolean; from: string; to: string } & Record<string, unknown>>(
      brand,
      p.id,
      'POST',
      R.teenGraduate(id),
      { dryRun: body.dryRun ? undefined : 0 },
      { reason: body.reason, segment: body.segment },
    );
    if (!r.dryRun)
      await this.log(req, brand, 'teen.graduate', 'member', id, {
        before: { segment: r.from },
        after: { segment: r.to },
        reason: body.reason ?? null,
        metadata: {
          guardianLinksStopped: r.guardianLinksToStop,
          rewardRequestsCancelled: r.rewardRequestsToCancel,
          parentAnswersDeleted: r.parentAnswersDeleted ?? null,
          guardianDeleted: r.guardianDeleted ?? null,
        },
      });
    return r;
  }

  /**
   * Turned 18 and did not accept adult terms: close. Points lapse and a delete request opens on the panel. The spec
   * gives this to the support team (Teen Safeguarding), so teen.review is enough.
   */
  @RequirePermissions('teen.review')
  @Post('teens/:id/close')
  async closeAdult(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(TeenReason)) body: TeenReason,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ closed: boolean; pointsLapsed: number; deleteRequestOpened: boolean }>(
      brand,
      p.id,
      'POST',
      R.teenClose(id),
      undefined,
      body,
    );
    await this.log(req, brand, 'teen.close', 'member', id, {
      after: { memberStatus: 'closed' },
      reason: body.reason,
      metadata: r,
    });
    return r;
  }

  // ---- data requests ----------------------------------------------------------------------------------------------
  @RequirePermissions('data_requests.manage')
  @Get('data-requests')
  async dataRequests(
    @Query(new ZodPipe(DataRequestList)) q: DataRequestList,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel
      .call<{ total: number }>(brand, p.id, 'GET', R.dataRequests, q)
      .catch((e: unknown) => {
        // A panel without the data-request routes: list MADP's own privacy requests for it instead.
        if (panelLacksRoute(e)) return this.copy.dataRequests(brand, q);
        throw e;
      });
    await this.log(req, brand, 'data_requests.search', 'data_request', undefined, {
      metadata: { status: q.status ?? 'open', total: r.total },
    });
    return r;
  }

  @RequirePermissions('data_requests.manage')
  @Get('data-requests/:id')
  async dataRequest(
    @Param('id', new ZodPipe(Id)) id: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call(brand, p.id, 'GET', R.dataRequest(id));
    await this.log(req, brand, 'data_request.view', 'data_request', id);
    return r;
  }

  @RequirePermissions('data_requests.manage')
  @Post('data-requests/:id/decision')
  async decideData(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(DataRequestDecision)) body: DataRequestDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ before: string; after: string }>(
      brand,
      p.id,
      'POST',
      R.dataRequestDecision(id),
      undefined,
      body,
    );
    await this.log(req, brand, `data_request.${body.status}`, 'data_request', id, {
      before: { status: r.before },
      after: { status: r.after },
      reason: body.reason,
    });
    return r;
  }

  /**
   * Hold, deactivate (30/60/90 days), delete (30/60-day window) or reactivate the member of a request, on the panel,
   * then mark the request done. The member is signed out on the panel at once.
   */
  @RequirePermissions('data_requests.manage', 'members.status')
  @Post('data-requests/:id/carry-out')
  carryOut(
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(DataRequestCarryOut)) body: DataRequestCarryOut,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.accounts.carryOut(p, b as PanelCode, id, body, req);
  }

  /** Holds, deactivations and deletes MADP carried out on this panel, with when each one ends. */
  @RequirePermissions('data_requests.manage')
  @Get('account-actions')
  accountActions(
    @Query(new ZodPipe(AccountActionList)) q: AccountActionList,
    @CurrentBrand() b: BrandSelection,
  ) {
    return this.accounts.list(b as PanelCode, q.state ?? 'active');
  }

  /** End a hold or deactivation now, or restore a deleted account (within 30 days of the delete). */
  @RequirePermissions('data_requests.manage', 'members.status')
  @Post('account-actions/:id/end')
  endAccountAction(
    @Param('id', new ZodPipe(z.string().uuid())) id: string,
    @Body(new ZodPipe(AccountActionStep)) body: AccountActionStep,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.accounts.end(p, b as PanelCode, id, body.reason, req);
  }

  /** Delete for good once the window is over: a second admin with privacy.execute (four eyes). */
  @RequirePermissions('data_requests.manage', 'members.status', 'privacy.execute')
  @Post('account-actions/:id/purge')
  purgeAccount(
    @Param('id', new ZodPipe(z.string().uuid())) id: string,
    @Body(new ZodPipe(AccountActionStep)) body: AccountActionStep,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.accounts.purge(p, b as PanelCode, id, body.reason, req);
  }
}

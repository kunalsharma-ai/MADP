import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  AddBenefitCodesSchema,
  AnswerBenefitHelpSchema,
  BENEFIT_PICTURE_BYTES,
  BenefitAdminOrdersQuerySchema,
  BenefitConversionsSchema,
  BenefitEarningSchema,
  BenefitOrderSchema,
  BenefitStatsQuerySchema,
  ConfirmBenefitsSchema,
  DecideBenefitOrderSchema,
  SaveBenefitBrandSchema,
  SaveBenefitCampaignSchema,
  SaveBenefitCategorySchema,
  SaveBenefitGameSchema,
  SaveBenefitRewardSchema,
  SaveCoinRulesSchema,
  SaveRankSettingsSchema,
  SimulateCoinsSchema,
  UpdateBenefitSettingsSchema,
  type BenefitDesk,
  type SaveCoinRules,
  type SaveRankSettings,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { mayOn } from '../auth/access.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Benefits } from './benefits.service.js';

const Id = new ZodPipe(z.string().regex(/^[a-f0-9]{24}$/));
const CodesQuery = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) });
const DropCodesQuery = z
  .object({ codeId: z.string().max(40).optional(), batch: z.string().max(80).optional() })
  .refine((q) => q.codeId || q.batch, 'Choose what to remove');
const LiabilityQuery = z.object({ fresh: z.string().optional() });

/**
 * Rewards & Benefits, run from MADP (Kunal, 30 Dec 2026). Every step has a route of its own, so the rights are given
 * section by section (auth/section-routes.ts), and every change is audited here. A code or a hand-over note never goes
 * into the audit log.
 */
@Controller('benefits')
export class BenefitsController {
  constructor(
    private readonly svc: Benefits,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `benefits.${action}`,
      targetType: 'benefit',
      targetId,
      ...extra,
    });
  }

  @RequirePermissions('benefits.read')
  @Get()
  desk(@CurrentPrincipal() p: Principal) {
    return this.svc.desk(p.id);
  }

  // ─── settings ─────────────────────────────────────────────────────────────

  @RequirePermissions('benefits.manage')
  @Patch('settings')
  async settings(
    @Body(new ZodPipe(UpdateBenefitSettingsSchema)) b: z.output<typeof UpdateBenefitSettingsSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const before = (await this.svc.desk(p.id)).settings;
    const d = await this.svc.settings(p.id, b);
    const keys = Object.keys(b) as (keyof typeof b)[];
    await this.log(req, 'settings', undefined, {
      before: Object.fromEntries(keys.map((k) => [k, before[k]])),
      after: b,
    });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('earning')
  async earning(
    @Body(new ZodPipe(BenefitEarningSchema)) b: z.output<typeof BenefitEarningSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const before = (await this.svc.desk(p.id)).earning;
    const d = await this.svc.earning(p.id, b);
    await this.log(req, 'earning', undefined, { before, after: b });
    return d;
  }

  // ─── how SampCoins are earned ─────────────────────────────────────────────

  @RequirePermissions('benefits.read')
  @Get('rules')
  rules(@CurrentPrincipal() p: Principal) {
    return this.svc.rules(p.id);
  }
  @RequirePermissions('benefits.manage')
  @Put('rules')
  async saveRules(
    @Body(new ZodPipe(SaveCoinRulesSchema)) b: SaveCoinRules,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const before = (await this.svc.rules(p.id)).rules;
    const v = await this.svc.saveRules(p.id, b);
    await this.log(req, 'rules', undefined, { before, after: b.rules, metadata: { reason: b.note } });
    return v;
  }
  /** Made-up members under rules that are not saved. Changes nothing, so nothing is logged. */
  @RequirePermissions('benefits.read')
  @Post('rules/simulate')
  @HttpCode(200)
  simulate(
    @Body(new ZodPipe(SimulateCoinsSchema)) b: z.output<typeof SimulateCoinsSchema>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.svc.simulate(p.id, b);
  }

  // ─── ranks, streak titles, achievements ───────────────────────────────────

  @RequirePermissions('benefits.read')
  @Get('ranks')
  ranks(@CurrentPrincipal() p: Principal) {
    return this.svc.ranks(p.id);
  }
  @RequirePermissions('benefits.manage')
  @Put('ranks')
  async saveRanks(
    @Body(new ZodPipe(SaveRankSettingsSchema)) b: SaveRankSettings,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const before = (await this.svc.ranks(p.id)).settings;
    const v = await this.svc.saveRanks(p.id, b);
    await this.log(req, 'ranks', undefined, { before, after: b.settings, metadata: { reason: b.note } });
    return v;
  }

  // ─── categories and brands ────────────────────────────────────────────────

  @RequirePermissions('benefits.manage')
  @Post('categories')
  @HttpCode(200)
  async addCategory(
    @Body(new ZodPipe(SaveBenefitCategorySchema)) b: z.output<typeof SaveBenefitCategorySchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'categories', null, b);
    await this.log(req, 'category.add', undefined, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('category-order')
  async orderCategories(
    @Body(new ZodPipe(BenefitOrderSchema)) b: z.output<typeof BenefitOrderSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.order(p.id, 'categories', b.ids);
    await this.log(req, 'category.order');
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('categories/:id')
  async editCategory(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveBenefitCategorySchema)) b: z.output<typeof SaveBenefitCategorySchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'categories', id, b);
    await this.log(req, 'category.edit', id, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Delete('categories/:id')
  async dropCategory(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const d = await this.svc.drop(p.id, 'categories', id);
    await this.log(req, 'category.delete', id);
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Post('brands')
  @HttpCode(200)
  async addBrand(
    @Body(new ZodPipe(SaveBenefitBrandSchema)) b: z.output<typeof SaveBenefitBrandSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'brands', null, b);
    await this.log(req, 'brand.add', undefined, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('brands/:id')
  async editBrand(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveBenefitBrandSchema)) b: z.output<typeof SaveBenefitBrandSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'brands', id, b);
    await this.log(req, 'brand.edit', id, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Delete('brands/:id')
  async dropBrand(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const d = await this.svc.drop(p.id, 'brands', id);
    await this.log(req, 'brand.delete', id);
    return d;
  }

  // ─── campaigns ────────────────────────────────────────────────────────────

  @RequirePermissions('benefits.manage')
  @Post('campaigns')
  @HttpCode(200)
  async addCampaign(
    @Body(new ZodPipe(SaveBenefitCampaignSchema)) b: z.output<typeof SaveBenefitCampaignSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'campaigns', null, b);
    await this.log(req, 'campaign.add', undefined, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('campaigns/:id')
  async editCampaign(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveBenefitCampaignSchema)) b: z.output<typeof SaveBenefitCampaignSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'campaigns', id, b);
    await this.log(req, 'campaign.edit', id, { after: b });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Delete('campaigns/:id')
  async dropCampaign(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const d = await this.svc.drop(p.id, 'campaigns', id);
    await this.log(req, 'campaign.delete', id);
    return d;
  }

  // ─── rewards and codes ────────────────────────────────────────────────────

  /** What of a reward goes into the log: never its coupon code. */
  private words({ code, audience, ...b }: z.output<typeof SaveBenefitRewardSchema>) {
    // Chosen people are counted, not named.
    return {
      ...b,
      audience: { ...audience, people: audience.people.length },
      ...(code ? { code: 'changed' } : {}),
    };
  }
  /** A notice to members needs the same right as "Tell members". */
  private mayTell(p: Principal, asked: boolean) {
    if (asked && !p.panels.every((b) => mayOn(p, b, { section: 'benefits_rewards', action: 'manage' })))
      throw new ForbiddenException('You may save this reward, but not tell members about it');
  }
  private reward(d: BenefitDesk, id: string) {
    const r = d.rewards.find((x) => x.rewardId === id);
    return (
      r && { title: r.title, points: r.points, stock: r.stock, on: r.on, to: r.to, countries: r.countries }
    );
  }
  @RequirePermissions('benefits.manage')
  @Post('rewards')
  @HttpCode(200)
  async addReward(
    @Body(new ZodPipe(SaveBenefitRewardSchema)) b: z.output<typeof SaveBenefitRewardSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.mayTell(p, b.notify.on);
    const d = await this.svc.save(p.id, 'rewards', null, b);
    await this.log(req, 'reward.add', undefined, { after: this.words(b) });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('reward-order')
  async orderRewards(
    @Body(new ZodPipe(BenefitOrderSchema)) b: z.output<typeof BenefitOrderSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.order(p.id, 'rewards', b.ids);
    await this.log(req, 'reward.order');
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('rewards/:id')
  async editReward(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveBenefitRewardSchema)) b: z.output<typeof SaveBenefitRewardSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const now = await this.svc.desk(p.id);
    const before = this.reward(now, id);
    this.mayTell(p, b.notify.on && !now.rewards.find((r) => r.rewardId === id)?.notify?.on);
    const d = await this.svc.save(p.id, 'rewards', id, b);
    await this.log(req, 'reward.edit', id, { before, after: this.words(b) });
    return d;
  }
  private async step(
    kind: 'rewards' | 'games',
    id: string,
    step: 'archive' | 'restore' | 'tell',
    p: Principal,
    req: Request,
  ) {
    const d = await this.svc.step(p.id, kind, id, step);
    await this.log(req, `${kind === 'rewards' ? 'reward' : 'game'}.${step}`, id);
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Post('rewards/:id/archive')
  @HttpCode(200)
  archiveReward(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.step('rewards', id, 'archive', p, req);
  }
  @RequirePermissions('benefits.manage')
  @Post('rewards/:id/restore')
  @HttpCode(200)
  restoreReward(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.step('rewards', id, 'restore', p, req);
  }
  /** Every member in the reward's countries hears about it once, except those who switched such news off. */
  @RequirePermissions('benefits.manage')
  @Post('rewards/:id/tell')
  @HttpCode(200)
  tell(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.step('rewards', id, 'tell', p, req);
  }
  @RequirePermissions('benefits.read')
  @Get('rewards/:id/codes')
  codes(
    @Param('id', Id) id: string,
    @Query(new ZodPipe(CodesQuery)) q: z.output<typeof CodesQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.svc.codes(p.id, id, q.page);
  }
  // A long list comes in parts, and the console is one address.
  @SkipThrottle()
  @RequirePermissions('benefits.manage')
  @Post('rewards/:id/codes')
  @HttpCode(200)
  async addCodes(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(AddBenefitCodesSchema)) b: z.output<typeof AddBenefitCodesSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.addCodes(p.id, id, b);
    if (!b.dry)
      await this.log(req, 'codes.add', id, { metadata: { ...r, sent: b.codes.length, batch: b.batch } });
    return r;
  }
  @RequirePermissions('benefits.manage')
  @Delete('rewards/:id/codes')
  async dropCodes(
    @Param('id', Id) id: string,
    @Query(new ZodPipe(DropCodesQuery)) q: z.output<typeof DropCodesQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.dropCodes(p.id, id, q);
    await this.log(req, 'codes.remove', id, { metadata: { ...r, batch: q.batch ?? null } });
    return r;
  }

  // ─── scratch cards and wheels ─────────────────────────────────────────────

  private gameWords = ({ audience, ...b }: z.output<typeof SaveBenefitGameSchema>) => ({
    ...b,
    audience: { ...audience, people: audience.people.length },
  });
  @RequirePermissions('benefits.manage')
  @Post('games')
  @HttpCode(200)
  async addGame(
    @Body(new ZodPipe(SaveBenefitGameSchema)) b: z.output<typeof SaveBenefitGameSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const d = await this.svc.save(p.id, 'games', null, b);
    await this.log(req, 'game.add', undefined, { after: this.gameWords(b) });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Put('games/:id')
  async editGame(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveBenefitGameSchema)) b: z.output<typeof SaveBenefitGameSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const g = (await this.svc.desk(p.id)).games.find((x) => x.gameId === id);
    const d = await this.svc.save(p.id, 'games', id, b);
    await this.log(req, 'game.edit', id, {
      before: g && {
        points: g.points,
        turn: g.turn,
        on: g.on,
        parts: g.parts.map((x) => ({
          id: x.id,
          weight: x.weight,
          most: x.most,
          on: x.on,
          rewardId: x.rewardId,
        })),
      },
      after: this.gameWords(b),
    });
    return d;
  }
  @RequirePermissions('benefits.manage')
  @Post('games/:id/archive')
  @HttpCode(200)
  archiveGame(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.step('games', id, 'archive', p, req);
  }
  @RequirePermissions('benefits.manage')
  @Post('games/:id/restore')
  @HttpCode(200)
  restoreGame(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.step('games', id, 'restore', p, req);
  }

  // ─── requests ─────────────────────────────────────────────────────────────

  /** Who took what, by name: a read of personal data, so it is audited. */
  @RequirePermissions('benefits.read', 'members.read')
  @Get('orders')
  async orders(
    @Query(new ZodPipe(BenefitAdminOrdersQuerySchema)) q: z.output<typeof BenefitAdminOrdersQuerySchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.orders(p.id, q);
    await this.log(req, 'orders.viewed', undefined, { metadata: { ...q, shown: r.items.length } });
    return r;
  }
  @RequirePermissions('benefits.manage')
  @Post('orders/:id/decide')
  @HttpCode(200)
  async decide(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(DecideBenefitOrderSchema)) b: z.output<typeof DecideBenefitOrderSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.decide(p.id, id, b);
    await this.log(req, `order.${b.decision}`, id, { reason: b.note || undefined });
    return r;
  }

  @RequirePermissions('benefits.manage')
  @Post('orders/:id/help')
  @HttpCode(200)
  async answer(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(AnswerBenefitHelpSchema)) b: z.output<typeof AnswerBenefitHelpSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.answer(p.id, id, b);
    await this.log(req, 'order.help', id);
    return r;
  }
  /** The shop's or the partner's own list of what was used at the till. */
  @RequirePermissions('benefits.manage')
  @Post('confirm')
  @HttpCode(200)
  async confirm(
    @Body(new ZodPipe(ConfirmBenefitsSchema)) b: z.output<typeof ConfirmBenefitsSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.confirm(p.id, b.refs);
    await this.log(req, 'orders.confirm', undefined, { metadata: { sent: b.refs.length, ...r } });
    return r;
  }

  // ─── partners and numbers ─────────────────────────────────────────────────

  @RequirePermissions('benefits.manage')
  @Post('conversions')
  @HttpCode(200)
  async conversions(
    @Body(new ZodPipe(BenefitConversionsSchema)) b: z.output<typeof BenefitConversionsSchema>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.svc.conversions(p.id, b.clicks);
    await this.log(req, 'conversions.add', undefined, { metadata: { sent: b.clicks.length, ...r } });
    return r;
  }
  @RequirePermissions('benefits.read')
  @Get('partner')
  partner(@CurrentPrincipal() p: Principal) {
    return this.svc.partner(p.id);
  }
  @RequirePermissions('benefits.read')
  @Get('stats')
  stats(
    @Query(new ZodPipe(BenefitStatsQuerySchema)) q: z.output<typeof BenefitStatsQuerySchema>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.svc.stats(p.id, q);
  }
  @RequirePermissions('benefits.read')
  @Get('liability')
  liability(
    @Query(new ZodPipe(LiabilityQuery)) q: z.output<typeof LiabilityQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.svc.liability(p.id, !!q.fresh);
  }

  // ─── pictures ─────────────────────────────────────────────────────────────

  @RequirePermissions('benefits.manage')
  @Post('pictures')
  @HttpCode(200)
  async addPicture(@CurrentPrincipal() p: Principal, @Req() req: Request) {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const c of req as AsyncIterable<Buffer>) {
      size += c.length;
      if (size <= BENEFIT_PICTURE_BYTES) parts.push(c);
    }
    if (size > BENEFIT_PICTURE_BYTES) throw new PayloadTooLargeException('A picture can be up to 900 KB');
    if (!size) throw new BadRequestException('Nothing has arrived');
    const r = await this.svc.addPicture(p.id, new Uint8Array(Buffer.concat(parts)));
    await this.log(req, 'picture.add', r.pictureId);
    return r;
  }
  /** For MADP's own screens, which load nothing from other sites. */
  @RequirePermissions('benefits.read')
  @SkipThrottle()
  @Get('pictures/:id')
  async picture(@Param('id', Id) id: string, @Res() res: Response) {
    const m = await this.svc.picture(id);
    res
      .set('content-type', m.type)
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, max-age=86400')
      .end(m.bytes);
  }
}

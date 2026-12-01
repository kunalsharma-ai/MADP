import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Request } from 'express';
import {
  FreshnessGoalPut,
  FreshnessOfferCreate,
  FreshnessOfferDecision,
  FreshnessQuery,
  FreshnessReminderDraft,
  FreshnessRulePut,
  PanelCode,
} from '@madp/contracts';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import {
  freshnessGoals,
  freshnessOffers,
  freshnessRules,
  messageTemplates,
  messageTemplateVersions,
} from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { AudienceService } from '../audience/audience.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AutomationService } from '../engagement/automation.service.js';
import { FreshnessService, DEFAULT_STALE_DAYS } from './freshness.service.js';
import { maxAgeFor, topicOf } from './freshness-rules.js';

const MemberQuery = z.object({ panel: PanelCode });

@Controller('profiles')
export class FreshnessController {
  constructor(
    private readonly freshness: FreshnessService,
    private readonly audience: AudienceService,
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly audit: AuditService,
    private readonly automations: AutomationService,
  ) {}

  /**
   * Counts only. Special-category (health) questions and attributes are listed only with health.sensitive.read. The
   * unfiltered view also saves today's numbers for the trend.
   */
  @RequirePermissions('audience.counts.read')
  @Get('freshness')
  async report(@Query(new ZodPipe(FreshnessQuery)) q: FreshnessQuery, @CurrentPrincipal() p: Principal) {
    const mode = this.audience.defaultMode();
    const [report, trend, reminders, offers] = await Promise.all([
      this.freshness.report(mode, {
        panel: q.panel,
        staleDays: q.staleDays,
        segment: q.segment,
        healthAllowed: p.permissions.includes('health.sensitive.read'),
        record: !q.panel && q.staleDays === DEFAULT_STALE_DAYS,
      }),
      this.freshness.trend(mode),
      this.freshness.reminderResults(mode, q.panel),
      this.freshness.offers(mode),
    ]);
    return { ...report, trend, reminders, offers };
  }

  /** This week against last week, for the dashboard card. */
  @RequirePermissions('dashboard.read')
  @Get('freshness/weekly')
  async weekly() {
    return { panels: await this.freshness.weekly(this.audience.defaultMode()) };
  }

  @RequirePermissions('questions.write')
  @Put('freshness/goals')
  async goal(
    @Body(new ZodPipe(FreshnessGoalPut)) b: FreshnessGoalPut,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const mode = this.audience.defaultMode();
    const key = and(
      eq(freshnessGoals.dataMode, mode),
      eq(freshnessGoals.panel, b.panel),
      eq(freshnessGoals.metric, b.metric),
    );
    if (b.target === null) await this.database.db.delete(freshnessGoals).where(key);
    else
      await this.database.db
        .insert(freshnessGoals)
        .values({ dataMode: mode, panel: b.panel, metric: b.metric, target: b.target, setBy: p.id })
        .onConflictDoUpdate({
          target: [freshnessGoals.dataMode, freshnessGoals.panel, freshnessGoals.metric],
          set: { target: b.target, setBy: p.id, setAt: new Date() },
        });
    await this.log(p, req, 'freshness.goal', 'freshness_goal', `${b.panel}:${b.metric}`, { ...b });
    return { ok: true };
  }

  @RequirePermissions('questions.write')
  @Put('freshness/rules')
  async rule(
    @Body(new ZodPipe(FreshnessRulePut)) b: FreshnessRulePut,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const mode = this.audience.defaultMode();
    const topic = b.topic.toLowerCase();
    const key = and(
      eq(freshnessRules.dataMode, mode),
      eq(freshnessRules.panel, b.panel),
      eq(freshnessRules.topic, topic),
    );
    if (b.maxAgeDays === null) await this.database.db.delete(freshnessRules).where(key);
    else
      await this.database.db
        .insert(freshnessRules)
        .values({ dataMode: mode, panel: b.panel, topic, maxAgeDays: b.maxAgeDays, setBy: p.id })
        .onConflictDoUpdate({
          target: [freshnessRules.dataMode, freshnessRules.panel, freshnessRules.topic],
          set: { maxAgeDays: b.maxAgeDays, setBy: p.id, setAt: new Date() },
        });
    await this.log(p, req, 'freshness.rule', 'freshness_rule', `${b.panel}:${topic}`, { ...b, topic });
    return { ok: true };
  }

  /** A bonus-points offer draft. Nothing reaches the panel or any member from here. */
  @RequirePermissions('loyalty.reconcile')
  @Post('freshness/offers')
  async offer(
    @Body(new ZodPipe(FreshnessOfferCreate)) b: FreshnessOfferCreate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const [row] = await this.database.db
      .insert(freshnessOffers)
      .values({ dataMode: this.audience.defaultMode(), ...b, createdBy: p.id })
      .returning();
    await this.log(p, req, 'freshness.offer.create', 'freshness_offer', row!.id, { ...b });
    return row;
  }

  /** Four eyes: whoever drafted the offer cannot decide it. */
  @RequirePermissions('loyalty.reconcile')
  @Post('freshness/offers/:id/decision')
  async decideOffer(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(FreshnessOfferDecision)) b: FreshnessOfferDecision,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const row = await this.database.db.query.freshnessOffers.findFirst({ where: eq(freshnessOffers.id, id) });
    if (!row) throw new NotFoundException();
    if (row.createdBy === p.id)
      throw new ForbiddenException('Another admin has to decide an offer you drafted');
    if (row.status !== 'draft') throw new BadRequestException(`This offer is already ${row.status}`);
    const [out] = await this.database.db
      .update(freshnessOffers)
      .set({
        status: b.decision === 'approve' ? 'approved' : 'rejected',
        decidedBy: p.id,
        decidedAt: new Date(),
      })
      .where(eq(freshnessOffers.id, id))
      .returning();
    await this.log(p, req, `freshness.offer.${b.decision}`, 'freshness_offer', id, {
      panel: row.panel,
      points: row.points,
    });
    return out;
  }

  /**
   * A "please update your profile" reminder for members whose newest answer is older than `days`, made as a draft
   * automation with the panel's newest profile-recovery message. It sends nothing until it is submitted, approved
   * by a second admin and switched on in Lifecycle automations.
   */
  @RequirePermissions('communications.manage')
  @Post('freshness/reminder-draft')
  async reminderDraft(
    @Body(new ZodPipe(FreshnessReminderDraft)) b: FreshnessReminderDraft,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const versions = await this.database.db
      .select({ id: messageTemplateVersions.id, status: messageTemplateVersions.status })
      .from(messageTemplateVersions)
      .innerJoin(messageTemplates, eq(messageTemplates.id, messageTemplateVersions.templateId))
      .where(and(eq(messageTemplates.panel, b.panel), eq(messageTemplates.kind, 'profile_recovery')))
      .orderBy(desc(messageTemplateVersions.createdAt));
    const pick = versions.find((v) => v.status === 'approved') ?? versions[0];
    if (!pick)
      throw new BadRequestException(
        'This panel has no "profile recovery" message yet. Make one in the Mailer library first.',
      );
    return this.automations.create(
      this.audience.defaultMode(),
      {
        panel: b.panel,
        name: `Profile freshness reminder (${b.days} days)`,
        trigger: 'stale_profile',
        config: { audience: {}, completionThreshold: 0.8, requiredQuestionIds: [], minDaysBetween: 30 },
        steps: [{ atDays: b.days, templateVersionId: pick.id, onlyIfIncomplete: false }],
      },
      { id: p.id, ip: req.ip ?? null },
    );
  }

  /**
   * One member's answers with their age, for the member card. Personal data: needs panellists.read and is audited.
   * Health answers only with health access.
   */
  @RequirePermissions('panellists.read')
  @Get('freshness/member/:personId')
  async member(
    @Param('personId', new ParseUUIDPipe()) personId: string,
    @Query(new ZodPipe(MemberQuery)) q: z.infer<typeof MemberQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const mode = this.audience.defaultMode();
    const health = p.permissions.includes('health.sensitive.read');
    const answers = await this.mongo.profileAnswers
      .find(
        {
          personId,
          panel: q.panel,
          dataMode: mode,
          ...(health ? {} : { sensitivity: { $ne: 'special_category' } }),
        },
        {
          projection: { _id: 0, sourceQuestionId: 1, questionVersion: 1, sourceUpdatedAt: 1, ingestedAt: 1 },
        },
      )
      .toArray();
    const ids = [...new Set(answers.map((a) => a.sourceQuestionId))];
    const labels = new Map(
      (
        await this.mongo.questionVersions
          .find(
            { panel: q.panel, dataMode: mode, sourceQuestionId: { $in: ids } },
            { projection: { sourceQuestionId: 1, label: 1, version: 1 } },
          )
          .toArray()
      ).map((d) => [`${d.sourceQuestionId}|${d.version}`, d.label]),
    );
    const rules = await this.database.db
      .select()
      .from(freshnessRules)
      .where(eq(freshnessRules.dataMode, mode));
    const now = Date.now();
    const items = answers
      .map((a) => {
        const at = a.sourceUpdatedAt ?? a.ingestedAt;
        const topic = topicOf(a.sourceQuestionId);
        const limit = maxAgeFor(topic, q.panel, rules, DEFAULT_STALE_DAYS);
        const ageDays = Math.floor((now - new Date(at).getTime()) / 86_400_000);
        return {
          sourceQuestionId: a.sourceQuestionId,
          label: labels.get(`${a.sourceQuestionId}|${a.questionVersion}`) ?? a.sourceQuestionId,
          topic,
          answeredAt: at,
          ageDays,
          maxAgeDays: limit,
          stale: ageDays > limit,
        };
      })
      .sort((a, b) => b.ageDays - a.ageDays);
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'freshness.member.read',
      targetType: 'master_person',
      targetId: personId,
      panel: q.panel,
      metadata: { answers: items.length, healthIncluded: health },
      ip: req.ip ?? null,
    });
    const bank = (
      await this.mongo.questionVersions.distinct('sourceQuestionId', { panel: q.panel, dataMode: mode })
    ).length;
    return { personId, panel: q.panel, questionBank: bank, items, hiddenHealth: !health };
  }

  private log(
    p: Principal,
    req: Request,
    action: string,
    targetType: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action,
      targetType,
      targetId,
      metadata,
      ip: req.ip ?? null,
    });
  }
}

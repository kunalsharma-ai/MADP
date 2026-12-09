import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Request } from 'express';
import {
  SupportFaqInput,
  SupportImapInput,
  SupportImport,
  SupportIntentInput,
  SupportIntentTest,
  SupportKeywordInput,
  SupportLimitInput,
  SupportReadyReplyInput,
  SupportReason,
  SupportReplay,
  SupportRuleInput,
  SupportSettingsInput,
  SupportMailTest,
  SupportSmtpInput,
  SupportSuggestionDecision,
  SupportSwitchUpdate,
  SupportSynonymInput,
  SupportTemplateInput,
  SupportTemplatePreview,
  SupportWordInput,
  RULE_OPERATORS,
  RULE_CONTROL_ACTIONS,
  SUPPORT_ACTION_CODES,
  type RuleCondition,
  type SupportSnapshot,
} from '@madp/contracts';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import {
  supportActionLimits,
  supportAutomationSettings,
  supportEmailOutbox,
  supportFaqArticles,
  supportIntentKeywords,
  supportIntents,
  supportReadyReplies,
  supportRules,
  supportSensitiveWords,
  supportSettings,
  supportSuggestions,
  supportSynonyms,
  supportTemplates,
  supportTickets,
  supportUnmatchedLog,
  supportVersions,
} from '../db/schema.js';
import { SupportStore } from './support-store.js';
import { SupportMailer } from './support-mailer.js';
import { SupportReports } from './support-reports.js';
import { SupportImporter } from './support-import.js';
import { SupportPanelGateway } from './panel-gateway.js';
import { IntakeAuth } from './intake-auth.js';
import { SupportLinker } from './support-link.js';
import { MailSender } from '../engagement/mail-sender.js';
import { detectIntent } from './engine/detect-intent.js';
import { evaluateRules } from './engine/evaluate-rules.js';
import { buildContext, knownFields, ruleContext, RULE_FIELDS, SAMPLE_SNAPSHOT } from './engine/context.js';
import { parseTemplate, placeholders, renderTemplate } from './engine/template.js';
import { maskText } from './engine/mask.js';
import { isOn } from './engine/automation.js';

const Code = z.string().regex(/^[A-Z][A-Z0-9_]{0,9}$/);
const RuleId = z.string().regex(/^[A-Z][A-Z0-9]{0,9}-[0-9A-Z]{1,8}$/);
const Uuid = z.string().uuid();
const Version = z.coerce.number().int().min(1).max(1_000_000);
const Panel = z.string().regex(/^[a-z][a-z0-9_]{1,15}$/);
const Period = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  panel: z.string().max(16).optional(),
  mode: z.enum(['live', 'demo']).optional(),
});
const DryRun = z.object({
  panel: Panel,
  intentCode: Code,
  message: z.string().max(1000).default(''),
  /** The member's data to test against; the sample member when left out. */
  snapshot: z.record(z.string(), z.unknown()).optional(),
  category: z.string().max(40).default(''),
  subCategory: z.string().max(60).nullable().default(null),
  surveyRef: z.string().max(40).nullable().default(null),
  redemptionRef: z.string().max(40).nullable().default(null),
});
const LimitsSignoff = z.object({
  by: z.string().trim().min(2).max(120),
  reason: z.string().trim().min(3).max(255),
});
const UnmatchedReview = z.object({
  intentCode: Code.nullable().optional(),
  keywords: z.array(z.string().trim().toLowerCase().min(2).max(80)).max(10).default([]),
});

/**
 * The Support settings of the console (spec 11, 15.4): automation switches, intents and keywords, the rule builder,
 * templates, FAQ, auto-action limits, ready replies, suggestions, reports, unmatched review, import and the e-mail and
 * panel keys. Leads (support.manage) change the bank; the switches above one intent, the limits, SMTP, inboxes and
 * panel keys are for a Super Admin (support.automation). Every change is versioned and audited, and applies at once.
 */
@Controller('support/config')
export class SupportConfigController {
  constructor(
    private readonly store: SupportStore,
    private readonly mailer: SupportMailer,
    private readonly reports: SupportReports,
    private readonly importer: SupportImporter,
    private readonly gateway: SupportPanelGateway,
    private readonly audit: AuditService,
    private readonly linker: SupportLinker,
    private readonly sender: MailSender,
  ) {}

  private log(
    req: Request,
    action: string,
    targetType: string,
    targetId: string,
    extra: Partial<Parameters<AuditService['record']>[0]> = {},
  ) {
    return this.audit.record({ ...AuditService.fromRequest(req), action, targetType, targetId, ...extra });
  }

  private checkPanels(list: string[]) {
    const known = this.store.panels.codes();
    const bad = list.filter((p) => p && !known.includes(p));
    if (bad.length) throw new BadRequestException(`Unknown panel: ${bad.join(', ')}`);
  }

  // ---- overview --------------------------------------------------------------------------------------------------

  /** What the console needs to draw the Support settings: panels, intents, fields, operators and actions. */
  @RequirePermissions('support.read')
  @Get('meta')
  async meta() {
    return {
      panels: this.store.panels.all().map((p) => ({
        code: p.code,
        name: p.name,
        sensitive: this.store.panels.sensitive(p.code),
        mode: this.gateway.mode(p.code),
        offers: this.gateway.offers(p.code),
      })),
      intents: await this.store.intents(),
      ruleFields: RULE_FIELDS,
      operators: RULE_OPERATORS,
      actions: [...SUPPORT_ACTION_CODES, ...RULE_CONTROL_ACTIONS],
      templateFields: knownFields(),
      sample: SAMPLE_SNAPSHOT,
    };
  }

  // ---- switches ----------------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('switches')
  async switches() {
    const rows = await this.store.switchRows();
    const now = new Date();
    return rows.map((r) => ({ ...r, on: isOn(r, now) }));
  }

  private async saveSwitch(b: SupportSwitchUpdate, p: Principal, req: Request) {
    if (b.scope === 'global' && (b.panel || b.intentCode))
      throw new BadRequestException('The global switch has no panel or intent');
    if (b.scope === 'panel' && (!b.panel || b.intentCode)) throw new BadRequestException('Pick one panel');
    if (b.scope === 'intent' && !b.intentCode) throw new BadRequestException('Pick an intent');
    this.checkPanels([b.panel]);
    const where = and(
      eq(supportAutomationSettings.scope, b.scope),
      eq(supportAutomationSettings.panel, b.panel),
      eq(supportAutomationSettings.intentCode, b.intentCode),
    );
    const before = await this.store.db.query.supportAutomationSettings.findFirst({ where });
    const values = {
      ...(b.enabled !== undefined ? { enabled: b.enabled } : {}),
      ...(b.pausedUntil !== undefined
        ? { pausedUntil: b.pausedUntil ? new Date(b.pausedUntil) : null, pauseEndLogged: !b.pausedUntil }
        : {}),
      ...(b.ackWhenOff !== undefined ? { ackWhenOff: b.ackWhenOff } : {}),
      ...(b.requireApproval !== undefined ? { requireApproval: b.requireApproval } : {}),
      ...(b.incidentMessage !== undefined ? { incidentMessage: b.incidentMessage } : {}),
      ...(b.incidentUntil !== undefined
        ? { incidentUntil: b.incidentUntil ? new Date(b.incidentUntil) : null }
        : {}),
      // A timed pause is "off until": the switch is off now and turns itself back on.
      ...(b.pausedUntil ? { enabled: false } : {}),
      reason: b.reason,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    const [after] = await this.store.db
      .insert(supportAutomationSettings)
      .values({ scope: b.scope, panel: b.panel, intentCode: b.intentCode, ...values })
      .onConflictDoUpdate({
        target: [
          supportAutomationSettings.scope,
          supportAutomationSettings.panel,
          supportAutomationSettings.intentCode,
        ],
        set: values,
      })
      .returning();
    const id = `${b.scope}:${b.panel}:${b.intentCode}`;
    const [{ n }] = (await this.store.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportVersions)
      .where(and(eq(supportVersions.entity, 'switch'), eq(supportVersions.entityId, id)))) as [{ n: number }];
    await this.store.recordVersion('switch', id, n + 1, after, p.id, b.reason);
    this.store.clearCache();
    await this.log(req, 'support.switch.update', 'support_switch', id, {
      before: before ?? null,
      after,
      reason: b.reason,
      panel: b.panel || null,
    });
    return { ...after!, on: isOn(after!) };
  }

  /** The global and panel switches, approval mode and incident messages: a Super Admin. */
  @RequirePermissions('support.automation')
  @Put('switches')
  async putSwitch(
    @Body(new ZodPipe(SupportSwitchUpdate)) b: SupportSwitchUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveSwitch(b, p, req);
  }

  /** One intent's switch, by a Support Lead. */
  @RequirePermissions('support.manage')
  @Put('switches/intent')
  async putIntentSwitch(
    @Body(new ZodPipe(SupportSwitchUpdate)) b: SupportSwitchUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (b.scope !== 'intent') throw new BadRequestException('Only an intent switch here');
    if (b.requireApproval !== undefined || b.incidentMessage !== undefined)
      throw new BadRequestException('Approval mode and incident messages are set by a Super Admin');
    return this.saveSwitch(b, p, req);
  }

  @RequirePermissions('support.read')
  @Get('switches/history')
  async switchHistory() {
    return this.store.db
      .select()
      .from(supportVersions)
      .where(eq(supportVersions.entity, 'switch'))
      .orderBy(desc(supportVersions.id))
      .limit(200);
  }

  // ---- intents and words -----------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('bank')
  async bank() {
    const [intents, keywords, synonyms, sensitive] = await Promise.all([
      this.store.db
        .select()
        .from(supportIntents)
        .orderBy(asc(supportIntents.sortOrder), asc(supportIntents.code)),
      this.store.db
        .select()
        .from(supportIntentKeywords)
        .orderBy(asc(supportIntentKeywords.intentCode), desc(supportIntentKeywords.weight)),
      this.store.db.select().from(supportSynonyms).orderBy(asc(supportSynonyms.word)),
      this.store.db.select().from(supportSensitiveWords).orderBy(asc(supportSensitiveWords.word)),
    ]);
    return { intents, keywords, synonyms, sensitive };
  }

  @RequirePermissions('support.manage')
  @Put('intents/:code')
  async putIntent(
    @Param('code', new ZodPipe(Code)) code: string,
    @Body(new ZodPipe(SupportIntentInput)) b: SupportIntentInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (b.code !== code) throw new BadRequestException('The code in the path and the body differ');
    this.checkPanels(b.panelScope);
    const before = await this.store.db.query.supportIntents.findFirst({
      where: eq(supportIntents.code, code),
    });
    const values = { ...b, memberLabelHi: b.memberLabelHi ?? null, updatedBy: p.id, updatedAt: new Date() };
    const [after] = await this.store.db
      .insert(supportIntents)
      .values(values)
      .onConflictDoUpdate({
        target: supportIntents.code,
        set: { ...values, version: sql`${supportIntents.version} + 1` },
      })
      .returning();
    await this.store.recordVersion('intent', code, after!.version, after, p.id);
    this.store.clearCache();
    await this.log(req, before ? 'support.intent.update' : 'support.intent.create', 'support_intent', code, {
      before: before ?? null,
      after,
    });
    return after;
  }

  @RequirePermissions('support.manage')
  @Post('keywords')
  async addKeyword(@Body(new ZodPipe(SupportKeywordInput)) b: SupportKeywordInput, @Req() req: Request) {
    const [row] = await this.store.db
      .insert(supportIntentKeywords)
      .values(b)
      .onConflictDoUpdate({
        target: [
          supportIntentKeywords.intentCode,
          supportIntentKeywords.keyword,
          supportIntentKeywords.language,
        ],
        set: { weight: b.weight },
      })
      .returning();
    this.store.clearCache();
    await this.log(req, 'support.keyword.save', 'support_keyword', row!.id, { after: b });
    return row;
  }

  @RequirePermissions('support.manage')
  @Delete('keywords/:id')
  async deleteKeyword(@Param('id', new ZodPipe(Uuid)) id: string, @Req() req: Request) {
    const [row] = await this.store.db
      .delete(supportIntentKeywords)
      .where(eq(supportIntentKeywords.id, id))
      .returning();
    if (!row) throw new NotFoundException();
    this.store.clearCache();
    await this.log(req, 'support.keyword.delete', 'support_keyword', id, { before: row });
    return { ok: true };
  }

  @RequirePermissions('support.manage')
  @Post('synonyms')
  async addSynonym(@Body(new ZodPipe(SupportSynonymInput)) b: SupportSynonymInput, @Req() req: Request) {
    const [row] = await this.store.db
      .insert(supportSynonyms)
      .values(b)
      .onConflictDoUpdate({ target: supportSynonyms.word, set: { mapsTo: b.mapsTo } })
      .returning();
    this.store.clearCache();
    await this.log(req, 'support.synonym.save', 'support_synonym', b.word, { after: b });
    return row;
  }

  @RequirePermissions('support.manage')
  @Delete('synonyms/:word')
  async deleteSynonym(@Param('word') word: string, @Req() req: Request) {
    const [row] = await this.store.db
      .delete(supportSynonyms)
      .where(eq(supportSynonyms.word, word))
      .returning();
    if (!row) throw new NotFoundException();
    this.store.clearCache();
    await this.log(req, 'support.synonym.delete', 'support_synonym', word, { before: row });
    return { ok: true };
  }

  @RequirePermissions('support.manage')
  @Post('sensitive')
  async addSensitive(@Body(new ZodPipe(SupportWordInput)) b: SupportWordInput, @Req() req: Request) {
    await this.store.db.insert(supportSensitiveWords).values(b).onConflictDoNothing();
    this.store.clearCache();
    await this.log(req, 'support.sensitive.add', 'support_sensitive_word', b.word);
    return { ok: true };
  }

  /** Removing a sensitive word lets those tickets be answered automatically: a Super Admin, with a reason. */
  @RequirePermissions('support.automation')
  @Post('sensitive/:word/delete')
  @HttpCode(200)
  async deleteSensitive(
    @Param('word') word: string,
    @Body(new ZodPipe(SupportReason)) b: SupportReason,
    @Req() req: Request,
  ) {
    const [row] = await this.store.db
      .delete(supportSensitiveWords)
      .where(eq(supportSensitiveWords.word, word))
      .returning();
    if (!row) throw new NotFoundException();
    this.store.clearCache();
    await this.log(req, 'support.sensitive.delete', 'support_sensitive_word', word, { reason: b.reason });
    return { ok: true };
  }

  /** The test box: which intent a message would get, with every score (spec 11, Intents & keywords). */
  @RequirePermissions('support.read')
  @Post('intents/test')
  @HttpCode(200)
  async testIntent(@Body(new ZodPipe(SupportIntentTest)) b: SupportIntentTest) {
    this.checkPanels([b.panel]);
    const bank = await this.store.bank(b.panel);
    const d = detectIntent(
      { message: b.message, category: b.category ?? null, subCategory: b.subCategory ?? null },
      bank,
    );
    return { ...d, scores: 'scores' in d ? d.scores.slice(0, 8) : [] };
  }

  // ---- rules -----------------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('rules')
  async rules(@Query('intent') intent?: string) {
    const rows = await this.store.db
      .select()
      .from(supportRules)
      .orderBy(asc(supportRules.intentCode), asc(supportRules.priority));
    return rows.filter((r) => !intent || r.intentCode === intent);
  }

  private validateRule(b: SupportRuleInput) {
    this.checkPanels(b.panelScope);
    const bad = b.conditions.filter(
      (c: RuleCondition) =>
        !(RULE_FIELDS as readonly string[]).includes(c.field) && !c.field.startsWith('ticket.'),
    );
    if (bad.length) throw new BadRequestException(`Unknown field: ${bad.map((c) => c.field).join(', ')}`);
  }

  @RequirePermissions('support.manage')
  @Put('rules/:id')
  async putRule(
    @Param('id', new ZodPipe(RuleId)) id: string,
    @Body(new ZodPipe(SupportRuleInput)) b: SupportRuleInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (b.id !== id) throw new BadRequestException('The rule id in the path and the body differ');
    this.validateRule(b);
    if (!(await this.store.intents()).some((i) => i.code === b.intentCode))
      throw new BadRequestException('Unknown intent');
    const exists = await this.store.db
      .select({ id: supportTemplates.id })
      .from(supportTemplates)
      .where(eq(supportTemplates.templateKey, b.templateKey))
      .limit(1);
    if (!exists.length)
      throw new BadRequestException(`No template ${b.templateKey} yet: add it in Templates first`);
    const before = await this.store.db.query.supportRules.findFirst({ where: eq(supportRules.id, id) });
    const values = {
      id,
      intentCode: b.intentCode,
      panelScope: b.panelScope,
      priority: b.priority,
      conditions: b.conditions,
      actionCode: b.actionCode,
      actionValue: b.actionValue == null ? null : String(b.actionValue),
      templateKey: b.templateKey,
      failTemplateKey: b.failTemplateKey,
      nextStatus: b.nextStatus,
      active: b.active,
      note: b.note,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    const [after] = await this.store.db
      .insert(supportRules)
      .values(values)
      .onConflictDoUpdate({
        target: supportRules.id,
        set: { ...values, version: sql`${supportRules.version} + 1` },
      })
      .returning();
    await this.store.recordVersion('rule', id, after!.version, after, p.id, b.reason);
    this.store.clearCache();
    await this.log(req, before ? 'support.rule.update' : 'support.rule.create', 'support_rule', id, {
      before: before ?? null,
      after,
      reason: b.reason ?? null,
    });
    return after;
  }

  @RequirePermissions('support.read')
  @Get('versions/:entity/:id')
  async versions(
    @Param('entity', new ZodPipe(z.enum(['rule', 'template', 'intent', 'limit', 'switch', 'setting'])))
    entity: string,
    @Param('id') id: string,
  ) {
    return this.store.versions(entity, id.slice(0, 120));
  }

  /** One-click rollback to an earlier version of a rule (spec 12, staff access). */
  @RequirePermissions('support.manage')
  @Post('rules/:id/restore/:version')
  @HttpCode(200)
  async restoreRule(
    @Param('id', new ZodPipe(RuleId)) id: string,
    @Param('version', new ZodPipe(Version)) version: number,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const [v] = await this.store.db
      .select()
      .from(supportVersions)
      .where(
        and(
          eq(supportVersions.entity, 'rule'),
          eq(supportVersions.entityId, id),
          eq(supportVersions.version, version),
        ),
      )
      .limit(1);
    if (!v) throw new NotFoundException('No such version');
    const d = v.data as typeof supportRules.$inferSelect;
    const values = {
      intentCode: d.intentCode,
      panelScope: d.panelScope,
      priority: d.priority,
      conditions: d.conditions,
      actionCode: d.actionCode,
      actionValue: d.actionValue,
      templateKey: d.templateKey,
      failTemplateKey: d.failTemplateKey,
      nextStatus: d.nextStatus,
      active: d.active,
      note: d.note,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    const before = await this.store.db.query.supportRules.findFirst({ where: eq(supportRules.id, id) });
    const [after] = await this.store.db
      .insert(supportRules)
      .values({ id, ...values })
      .onConflictDoUpdate({
        target: supportRules.id,
        set: { ...values, version: sql`${supportRules.version} + 1` },
      })
      .returning();
    await this.store.recordVersion('rule', id, after!.version, after, p.id, `Restored version ${version}`);
    this.store.clearCache();
    await this.log(req, 'support.rule.restore', 'support_rule', id, {
      before: before ?? null,
      after,
      reason: `Restored version ${version}`,
    });
    return after;
  }

  /** Dry run: which rule fires for a message and a member's data, with the trace and the reply (nothing is sent). */
  @RequirePermissions('support.read')
  @Post('rules/dry-run')
  @HttpCode(200)
  async dryRun(@Body(new ZodPipe(DryRun)) b: z.infer<typeof DryRun>) {
    this.checkPanels([b.panel]);
    const snap = { ...SAMPLE_SNAPSHOT, ...(b.snapshot ?? {}) } as SupportSnapshot;
    const rules = await this.store.rulesFor(b.intentCode, b.panel);
    const ctx = ruleContext(snap, {
      category: b.category,
      subCategory: b.subCategory,
      surveyRef: b.surveyRef,
      redemptionRef: b.redemptionRef,
      reopenedCount: 0,
      notSolvedCount: 0,
      tags: [],
      text: b.message,
    });
    const { rule, trace } = evaluateRules(rules, ctx);
    let reply: { subject: string; body: string } | null = null;
    let replyError: string | null = null;
    if (rule) {
      const tpl = await this.store.pickTemplate(rule.templateKey, b.panel, 'en', 'dry-run');
      if (tpl)
        try {
          reply = renderTemplate(
            tpl,
            buildContext(snap, this.previewExtras(b.panel, await this.store.config())),
          );
        } catch (e) {
          replyError = (e as Error).message;
        }
      else replyError = `No template ${rule.templateKey} for this panel`;
    }
    return {
      rule,
      trace,
      reply: reply ? { subject: maskText(reply.subject), body: maskText(reply.body) } : null,
      replyError,
    };
  }

  private previewExtras(
    panel: string,
    cfg: Awaited<ReturnType<SupportStore['config']>>,
    ticketNo = `${panel.toUpperCase()}-2612-00001`,
  ) {
    const pc = cfg.panels[panel];
    return {
      ticketNo,
      firstName: SAMPLE_SNAPSHOT.first_name ?? 'Priya',
      panelName: this.store.panels.name(panel),
      signature: pc?.signature ?? `Team ${this.store.panels.name(panel)} Support`,
      supportHours: cfg.businessHours.label,
      slaHours: cfg.slaHours['3'] ?? 24,
      redeemLink: pc?.redeemLink ?? null,
      profileLink: pc?.profileLink ?? null,
      privacyLink: pc?.privacyLink ?? null,
      sensitivePanel: this.store.panels.sensitive(panel),
      creditedPoints: 50,
      incidentMessage: null,
    };
  }

  // ---- templates -------------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('templates')
  async templates(@Query('panel') panel?: string, @Query('key') key?: string) {
    const rows = await this.store.db
      .select()
      .from(supportTemplates)
      .orderBy(
        asc(supportTemplates.templateKey),
        asc(supportTemplates.panel),
        asc(supportTemplates.language),
        asc(supportTemplates.variantNo),
      );
    return rows.filter((r) => (!panel || r.panel === panel) && (!key || r.templateKey === key));
  }

  private checkTemplate(subject: string, body: string) {
    const fields = new Set(knownFields());
    try {
      parseTemplate(subject);
      parseTemplate(body);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const unknown = [...placeholders(subject), ...placeholders(body)].filter((f) => !fields.has(f));
    if (unknown.length)
      throw new BadRequestException(
        `Unknown placeholder: ${[...new Set(unknown)].map((f) => `{{${f}}}`).join(', ')}`,
      );
  }

  @RequirePermissions('support.manage')
  @Put('templates')
  async putTemplate(
    @Body(new ZodPipe(SupportTemplateInput)) b: SupportTemplateInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    this.checkTemplate(b.subject, b.body);
    const where = and(
      eq(supportTemplates.templateKey, b.templateKey),
      eq(supportTemplates.panel, b.panel),
      eq(supportTemplates.language, b.language),
      eq(supportTemplates.variantNo, b.variantNo),
    );
    const before = await this.store.db.query.supportTemplates.findFirst({ where });
    const values = {
      templateKey: b.templateKey,
      panel: b.panel,
      language: b.language,
      variantNo: b.variantNo,
      subject: b.subject,
      body: b.body,
      active: b.active,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    const [after] = await this.store.db
      .insert(supportTemplates)
      .values(values)
      .onConflictDoUpdate({
        target: [
          supportTemplates.templateKey,
          supportTemplates.panel,
          supportTemplates.language,
          supportTemplates.variantNo,
        ],
        set: {
          subject: b.subject,
          body: b.body,
          active: b.active,
          updatedBy: p.id,
          updatedAt: new Date(),
          version: sql`${supportTemplates.version} + 1`,
        },
      })
      .returning();
    await this.store.recordVersion('template', after!.id, after!.version, after, p.id, b.reason);
    await this.log(
      req,
      before ? 'support.template.update' : 'support.template.create',
      'support_template',
      after!.id,
      {
        before: before ?? null,
        after,
        reason: b.reason ?? null,
        panel: b.panel,
      },
    );
    return after;
  }

  @RequirePermissions('support.manage')
  @Post('templates/:id/restore/:version')
  @HttpCode(200)
  async restoreTemplate(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @Param('version', new ZodPipe(Version)) version: number,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const [v] = await this.store.db
      .select()
      .from(supportVersions)
      .where(
        and(
          eq(supportVersions.entity, 'template'),
          eq(supportVersions.entityId, id),
          eq(supportVersions.version, version),
        ),
      )
      .limit(1);
    if (!v) throw new NotFoundException('No such version');
    const d = v.data as typeof supportTemplates.$inferSelect;
    const [after] = await this.store.db
      .update(supportTemplates)
      .set({
        subject: d.subject,
        body: d.body,
        active: d.active,
        updatedBy: p.id,
        updatedAt: new Date(),
        version: sql`${supportTemplates.version} + 1`,
      })
      .where(eq(supportTemplates.id, id))
      .returning();
    if (!after) throw new NotFoundException();
    await this.store.recordVersion('template', id, after.version, after, p.id, `Restored version ${version}`);
    await this.log(req, 'support.template.restore', 'support_template', id, {
      after,
      reason: `Restored version ${version}`,
    });
    return after;
  }

  /** Preview with the sample member (or a real ticket's last data, masked). Unknown placeholders are refused. */
  @RequirePermissions('support.read')
  @Post('templates/preview')
  @HttpCode(200)
  async previewTemplate(@Body(new ZodPipe(SupportTemplatePreview)) b: SupportTemplatePreview) {
    this.checkPanels([b.panel]);
    this.checkTemplate(b.subject, b.body);
    let snap: SupportSnapshot = SAMPLE_SNAPSHOT;
    let ticketNo: string | undefined;
    if (b.ticketNo) {
      const t = await this.store.db.query.supportTickets.findFirst({
        where: and(eq(supportTickets.ticketNo, b.ticketNo), eq(supportTickets.panel, b.panel)),
      });
      if (t?.lastSnapshot) snap = t.lastSnapshot as SupportSnapshot;
      ticketNo = t?.ticketNo;
    }
    try {
      const out = renderTemplate(
        b,
        buildContext(snap, this.previewExtras(b.panel, await this.store.config(), ticketNo)),
      );
      return { ok: true, subject: maskText(out.subject), body: maskText(out.body) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  // ---- FAQ -------------------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('faq')
  async faq(@Query('panel') panel?: string) {
    const rows = await this.store.db
      .select()
      .from(supportFaqArticles)
      .orderBy(asc(supportFaqArticles.panel), asc(supportFaqArticles.topic), asc(supportFaqArticles.title));
    return rows.filter((r) => !panel || r.panel === panel);
  }

  @RequirePermissions('support.manage')
  @Post('faq')
  async addFaq(
    @Body(new ZodPipe(SupportFaqInput)) b: SupportFaqInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const [row] = await this.store.db
      .insert(supportFaqArticles)
      .values({ ...b, updatedBy: p.id })
      .returning();
    await this.log(req, 'support.faq.create', 'support_faq', row!.id, { after: row, panel: b.panel });
    return row;
  }

  @RequirePermissions('support.manage')
  @Put('faq/:id')
  async putFaq(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @Body(new ZodPipe(SupportFaqInput)) b: SupportFaqInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const before = await this.store.db.query.supportFaqArticles.findFirst({
      where: eq(supportFaqArticles.id, id),
    });
    if (!before) throw new NotFoundException();
    const [row] = await this.store.db
      .update(supportFaqArticles)
      .set({ ...b, updatedBy: p.id, updatedAt: new Date() })
      .where(eq(supportFaqArticles.id, id))
      .returning();
    await this.log(req, 'support.faq.update', 'support_faq', id, { before, after: row, panel: b.panel });
    return row;
  }

  // ---- limits ----------------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('limits')
  async limits() {
    const rows = await this.store.db
      .select()
      .from(supportActionLimits)
      .orderBy(asc(supportActionLimits.actionCode), asc(supportActionLimits.panel));
    const signoff = await this.store.setting<{ by: string; at: string }>('limits.signoff');
    return { rows, signoff: signoff.value };
  }

  /** Auto-action caps move points and rewards: a Super Admin, with a reason (spec 8, 12). */
  @RequirePermissions('support.automation')
  @Put('limits')
  async putLimit(
    @Body(new ZodPipe(SupportLimitInput)) b: SupportLimitInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const where = and(
      eq(supportActionLimits.actionCode, b.actionCode),
      eq(supportActionLimits.panel, b.panel),
    );
    const before = await this.store.db.query.supportActionLimits.findFirst({ where });
    const values = {
      maxCount: b.maxCount,
      windowHours: b.windowHours,
      per: b.per,
      maxValue: b.maxValue,
      dailyTotalValue: b.dailyTotalValue,
      active: b.active,
      updatedBy: p.id,
      updatedAt: new Date(),
    };
    const [after] = await this.store.db
      .insert(supportActionLimits)
      .values({ actionCode: b.actionCode, panel: b.panel, ...values })
      .onConflictDoUpdate({
        target: [supportActionLimits.actionCode, supportActionLimits.panel],
        set: { ...values, version: sql`${supportActionLimits.version} + 1` },
      })
      .returning();
    const id = `${b.actionCode}:${b.panel}`;
    await this.store.recordVersion('limit', id, after!.version, after, p.id, b.reason);
    // A changed limit needs finance's sign-off again.
    await this.store.saveSetting('limits.signoff', null, p.id);
    await this.log(req, 'support.limit.update', 'support_limit', id, {
      before: before ?? null,
      after,
      reason: b.reason,
      panel: b.panel || null,
    });
    return after;
  }

  /** Records that finance signed off the limits (spec 19.4, Pack 6). */
  @RequirePermissions('support.automation')
  @Post('limits/signoff')
  @HttpCode(200)
  async signoff(
    @Body(new ZodPipe(LimitsSignoff)) b: z.infer<typeof LimitsSignoff>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const value = { by: b.by, at: new Date().toISOString(), recordedBy: p.id };
    await this.store.saveSetting('limits.signoff', value, p.id);
    await this.log(req, 'support.limit.signoff', 'support_limit', 'all', { after: value, reason: b.reason });
    return value;
  }

  // ---- settings, e-mail, keys ------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('settings')
  async settings() {
    const cfg = await this.store.config();
    const general = await this.store.rawGeneral();
    const smtp = await this.store.setting<Record<string, unknown>>('smtp');
    const imap: Record<string, unknown> = {};
    const smtpPanels: Record<string, unknown> = {};
    const smtpUses: Record<string, string> = {};
    const keys: Record<string, { set: boolean; createdAt: string | null }> = {};
    for (const p of this.store.panels.codes()) {
      const s = await this.store.setting<Record<string, unknown>>(`imap.${p}`);
      imap[p] = s.value ? { ...s.value, passwordSet: !!s.secret } : null;
      const own = await this.store.setting<Record<string, unknown>>(`smtp.${p}`);
      smtpPanels[p] = own.value ? { ...own.value, passwordSet: !!own.secret } : null;
      smtpUses[p] = await this.mailer.smtpState(p);
      const k = await this.store.setting<{ createdAt: string }>(`intake.${p}`);
      keys[p] = { set: !!k.secret, createdAt: k.value?.createdAt ?? null };
    }
    const outbox = await this.store.db
      .select({ status: supportEmailOutbox.status, n: sql<number>`count(*)::int` })
      .from(supportEmailOutbox)
      .groupBy(supportEmailOutbox.status);
    return {
      effective: cfg,
      saved: general.value,
      version: general.version,
      smtp: smtp.value ? { ...smtp.value, passwordSet: !!smtp.secret } : null,
      /** Each panel's own mail server (Kunal, 9 Dec 2026), and which server its mail uses now. */
      smtpPanels,
      smtpUses,
      imap,
      intakeKeys: keys,
      links: await this.linker.statuses(),
      madpUrl: this.linker.madpUrl(),
      outbox: Object.fromEntries(outbox.map((o) => [o.status, o.n])),
    };
  }

  @RequirePermissions('support.manage')
  @Put('settings')
  async putSettings(
    @Body(new ZodPipe(SupportSettingsInput)) b: SupportSettingsInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (b.panels) this.checkPanels(Object.keys(b.panels));
    const { reason, ...rest } = b;
    const before = await this.store.rawGeneral();
    const next = {
      ...before.value,
      ...rest,
      panels: { ...((before.value.panels as Record<string, unknown>) ?? {}), ...(rest.panels ?? {}) },
    };
    await this.store.saveSetting('general', next, p.id);
    await this.store.recordVersion('setting', 'general', before.version + 1, next, p.id, reason);
    await this.log(req, 'support.settings.update', 'support_setting', 'general', {
      before: before.value,
      after: next,
      reason,
    });
    return { ok: true };
  }

  /**
   * The shared SMTP server, or a brand's own one with `panel` (Kunal, 9 Dec 2026: each panel sends from its own
   * mailbox). Switching sending on is the owner's go-ahead to e-mail that brand's members: until then replies show
   * only in the panel's ticket box. The password is kept encrypted and never returned.
   */
  @RequirePermissions('support.automation')
  @Put('smtp')
  async putSmtp(
    @Body(new ZodPipe(SupportSmtpInput)) b: SupportSmtpInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { password, reason, panel, ...value } = b;
    if (panel) this.checkPanels([panel]);
    const key = panel ? `smtp.${panel}` : 'smtp';
    const before = await this.store.setting<Record<string, unknown>>(key);
    await this.store.saveSetting(key, value, p.id, password === undefined ? undefined : password);
    await this.log(req, 'support.smtp.update', 'support_setting', key, {
      before: before.value,
      after: { ...value, passwordChanged: password !== undefined },
      reason,
      ...(panel ? { panel } : {}),
    });
    return { ok: true };
  }

  /** Removes a brand's own server: its mail goes through the shared server again. */
  @RequirePermissions('support.automation')
  @Delete('smtp/:panel')
  @HttpCode(200)
  async deleteSmtp(
    @Param('panel', new ZodPipe(Panel)) panel: string,
    @Query('reason') reason: string | undefined,
    @Req() req: Request,
  ) {
    this.checkPanels([panel]);
    if (!reason || reason.trim().length < 3) throw new BadRequestException('Write a reason');
    const key = `smtp.${panel}`;
    const before = await this.store.setting<Record<string, unknown>>(key);
    await this.store.db.delete(supportSettings).where(eq(supportSettings.key, key));
    await this.log(req, 'support.smtp.remove', 'support_setting', key, {
      before: before.value,
      reason,
      panel,
    });
    return { ok: true };
  }

  /** Logs in to the shared server, or a brand's own one (`?panel=`). Sends nothing. */
  @RequirePermissions('support.automation')
  @Post('smtp/test')
  @HttpCode(200)
  async testSmtp(@Req() req: Request, @Query('panel') panel?: string) {
    if (panel) this.checkPanels([panel]);
    const r = await this.mailer.verifySmtp(panel || null);
    await this.log(req, 'support.smtp.test', 'support_setting', panel ? `smtp.${panel}` : 'smtp', {
      outcome: r.ok ? 'success' : 'failure',
      ...(panel ? { panel } : {}),
    });
    return r;
  }

  /**
   * A test of a brand's support e-mail (the real layout with sample text) to one address on Sending control's test
   * list, through the brand's own server. Never to a member.
   */
  @RequirePermissions('support.automation')
  @Post('mail-test')
  @HttpCode(200)
  async mailTest(
    @Body(new ZodPipe(SupportMailTest)) b: SupportMailTest,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const r = await this.sender.supportTest(b.panel, b.to, b.kind, { id: p.id, ip: req.ip ?? null });
    await this.log(req, 'support.mail.test', 'support_setting', `smtp.${b.panel}`, {
      outcome: r.ok ? 'success' : 'failure',
      panel: b.panel,
      metadata: { kind: b.kind, smtp: r.smtp },
    });
    return r;
  }

  @RequirePermissions('support.automation')
  @Put('imap')
  async putImap(
    @Body(new ZodPipe(SupportImapInput)) b: SupportImapInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const { password, reason, panel, ...value } = b;
    const before = await this.store.setting<Record<string, unknown>>(`imap.${panel}`);
    await this.store.saveSetting(`imap.${panel}`, value, p.id, password === undefined ? undefined : password);
    await this.log(req, 'support.imap.update', 'support_setting', `imap.${panel}`, {
      before: before.value,
      after: { ...value, passwordChanged: password !== undefined },
      reason,
      panel,
    });
    return { ok: true };
  }

  /**
   * Links one panel's help desk now, over the panel token (contract 1.8.0, `admin.support.link`): MADP's address, the
   * panel code and the intake key (made if there is none). The support worker does the same every few minutes.
   */
  @RequirePermissions('support.automation')
  @Post('link/:panel')
  @HttpCode(200)
  async linkNow(
    @Param('panel', new ZodPipe(Panel)) panel: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([panel]);
    const r = await this.linker.check(panel, p.id);
    await this.log(req, 'support.intake_link.check', 'panel', panel, {
      panel,
      outcome: r.state === 'error' ? 'failure' : 'success',
      metadata: { state: r.state },
    });
    return r;
  }

  /**
   * A new intake key for a panel: the panel's backend signs its ticket calls with it, and making a new one stops the
   * old one at once. A panel on contract 1.8.0 gets it over its token at once, so the key is never shown; only a
   * panel on an older image gets it shown once, for its server environment (the old way).
   */
  @RequirePermissions('support.automation')
  @Post('intake-key/:panel')
  @HttpCode(200)
  async intakeKey(
    @Param('panel', new ZodPipe(Panel)) panel: string,
    @Body(new ZodPipe(SupportReason)) b: SupportReason,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([panel]);
    const key = IntakeAuth.newKey();
    await this.store.saveSetting(`intake.${panel}`, { createdAt: new Date().toISOString() }, p.id, key);
    await this.log(req, 'support.intake_key.rotate', 'panel', panel, { reason: b.reason, panel });
    const link = await this.linker.check(panel, p.id);
    if (link.state === 'linked')
      return {
        panel,
        key: null,
        link,
        note: 'The new key was sent to the panel over its token. Nothing to copy.',
      };
    return {
      panel,
      key,
      link,
      note: 'This panel can’t take the key over its token yet (older image). Copy it into the panel backend now (server .env). It is not shown again.',
    };
  }

  // ---- ready replies ---------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('ready-replies')
  async readyReplies() {
    return this.store.db.select().from(supportReadyReplies).orderBy(asc(supportReadyReplies.title));
  }

  @RequirePermissions('support.manage')
  @Post('ready-replies')
  async addReadyReply(
    @Body(new ZodPipe(SupportReadyReplyInput)) b: SupportReadyReplyInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const [row] = await this.store.db
      .insert(supportReadyReplies)
      .values({ ...b, updatedBy: p.id })
      .returning();
    await this.log(req, 'support.ready_reply.create', 'support_ready_reply', row!.id, { after: row });
    return row;
  }

  @RequirePermissions('support.manage')
  @Put('ready-replies/:id')
  async putReadyReply(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @Body(new ZodPipe(SupportReadyReplyInput)) b: SupportReadyReplyInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    this.checkPanels([b.panel]);
    const before = await this.store.db.query.supportReadyReplies.findFirst({
      where: eq(supportReadyReplies.id, id),
    });
    if (!before) throw new NotFoundException();
    const [row] = await this.store.db
      .update(supportReadyReplies)
      .set({ ...b, updatedBy: p.id, updatedAt: new Date() })
      .where(eq(supportReadyReplies.id, id))
      .returning();
    await this.log(req, 'support.ready_reply.update', 'support_ready_reply', id, { before, after: row });
    return row;
  }

  // ---- suggestions -----------------------------------------------------------------------------------------------

  @RequirePermissions('support.read')
  @Get('suggestions')
  async suggestions(@Query('status') status = 'pending') {
    return this.store.db
      .select()
      .from(supportSuggestions)
      .where(eq(supportSuggestions.status, String(status).slice(0, 20)))
      .orderBy(desc(supportSuggestions.createdAt))
      .limit(200);
  }

  /** Approving adds the keywords to the intent and saves the reply as a ready reply (or a template draft). */
  @RequirePermissions('support.manage')
  @Post('suggestions/:id/decide')
  @HttpCode(200)
  async decide(
    @Param('id', new ZodPipe(Uuid)) id: string,
    @Body(new ZodPipe(SupportSuggestionDecision)) b: SupportSuggestionDecision,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const s = await this.store.db.query.supportSuggestions.findFirst({
      where: and(eq(supportSuggestions.id, id), eq(supportSuggestions.status, 'pending')),
    });
    if (!s) throw new NotFoundException('No pending suggestion');
    if (s.suggestedBy === p.id && b.approve)
      throw new BadRequestException('Another lead approves your own suggestion');
    await this.store.db.transaction(async (tx) => {
      if (b.approve) {
        for (const k of s.keywords)
          await tx
            .insert(supportIntentKeywords)
            .values({ intentCode: s.intentCode, keyword: k, language: 'en', weight: 3 })
            .onConflictDoNothing();
        if (s.body)
          await tx.insert(supportReadyReplies).values({
            title: s.subject || `Reply for ${s.intentCode}`,
            body: s.body,
            panel: s.panel,
            intentCode: s.intentCode,
            updatedBy: p.id,
          });
      }
      await tx
        .update(supportSuggestions)
        .set({
          status: b.approve ? 'approved' : 'rejected',
          decidedBy: p.id,
          decidedAt: new Date(),
          decisionNote: b.note,
        })
        .where(eq(supportSuggestions.id, id));
    });
    this.store.clearCache();
    await this.log(
      req,
      b.approve ? 'support.suggestion.approve' : 'support.suggestion.reject',
      'support_suggestion',
      id,
      { after: { keywords: s.keywords, intent: s.intentCode }, reason: b.note || null },
    );
    return { ok: true };
  }

  // ---- reports and unmatched review ------------------------------------------------------------------------------

  private period(q: z.infer<typeof Period>) {
    const to = q.to ? new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000) : new Date();
    const from = q.from ? new Date(`${q.from}T00:00:00+05:30`) : new Date(to.getTime() - 30 * 86_400_000);
    if (q.panel) this.checkPanels([q.panel]);
    return { from, to, panel: q.panel || null, mode: q.mode ?? 'live' };
  }

  @RequirePermissions('support.read', 'reports.read')
  @Get('reports')
  async metrics(@Query(new ZodPipe(Period)) q: z.infer<typeof Period>) {
    return this.reports.metrics(this.period(q));
  }

  @RequirePermissions('support.read')
  @Get('unmatched')
  async unmatched(@Query(new ZodPipe(Period)) q: z.infer<typeof Period>) {
    return this.reports.unmatched(this.period(q));
  }

  /** Marks an unmatched message reviewed; with an intent, adds the keywords to it ("convert to intent"). */
  @RequirePermissions('support.manage')
  @Post('unmatched/:ticketId/review')
  @HttpCode(200)
  async review(
    @Param('ticketId', new ZodPipe(z.coerce.number().int().positive())) ticketId: number,
    @Body(new ZodPipe(UnmatchedReview)) b: z.infer<typeof UnmatchedReview>,
    @Req() req: Request,
  ) {
    if (b.intentCode)
      for (const k of b.keywords)
        await this.store.db
          .insert(supportIntentKeywords)
          .values({ intentCode: b.intentCode, keyword: k, language: 'en', weight: 3 })
          .onConflictDoNothing();
    const [row] = await this.store.db
      .update(supportUnmatchedLog)
      .set({ reviewed: true, convertedToIntent: b.intentCode ?? null })
      .where(eq(supportUnmatchedLog.ticketId, ticketId))
      .returning();
    if (!row) throw new NotFoundException();
    this.store.clearCache();
    await this.log(req, 'support.unmatched.review', 'support_ticket', String(ticketId), { after: b });
    return { ok: true };
  }

  // ---- import ----------------------------------------------------------------------------------------------------

  /** Bank CSVs in the formats of spec 19.3. A dry run first; saving refuses any file with an error row. */
  @RequirePermissions('support.manage')
  @Post('import')
  @HttpCode(200)
  async import(
    @Body(new ZodPipe(SupportImport)) b: SupportImport,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.importer.run(b.kind, b.csv, b.dryRun, p.id);
    if (r.saved)
      await this.log(req, 'support.bank.import', 'support_bank', b.kind, { metadata: { rows: r.total } });
    return r;
  }

  @RequirePermissions('support.manage')
  @Post('replay')
  @HttpCode(200)
  async replay(
    @Body(new ZodPipe(SupportReplay)) b: SupportReplay,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.importer.replay(b.csv, p.id);
    await this.log(req, 'support.bank.replay', 'support_bank', 'replay', {
      metadata: { total: 'total' in r ? r.total : 0, accuracy: 'accuracy' in r ? r.accuracy : null },
    });
    return r;
  }

  @RequirePermissions('support.read')
  @Get('launch-check')
  async launchCheck() {
    return this.importer.launchCheck();
  }
}

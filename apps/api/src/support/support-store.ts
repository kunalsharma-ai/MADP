import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { RuleCondition } from '@madp/contracts';
import { Database } from '../db/database.js';
import {
  brandSettings,
  supportActionLimits,
  supportAutomationSettings,
  supportFaqArticles,
  supportIntentKeywords,
  supportIntents,
  supportMessages,
  supportReadyReplies,
  supportRules,
  supportSensitiveWords,
  supportSettings,
  supportSynonyms,
  supportTemplates,
  supportTickets,
  supportVersions,
} from '../db/schema.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import {
  BANK_FAQ,
  BANK_INTENTS,
  BANK_KEYWORDS,
  BANK_LIMITS,
  BANK_READY_REPLIES,
  BANK_RULES,
  BANK_SENSITIVE,
  BANK_SYNONYMS,
  BANK_TEMPLATES,
  templateBody,
} from './bank/default-bank.js';
import { categoryKey, type Bank, type Keyword } from './engine/detect-intent.js';
import { sortSynonyms } from './engine/normalise.js';
import { indexSwitches, type SwitchRow, type Switches } from './engine/automation.js';
import { resolveReplyTo } from './reply-to.js';
import { DEFAULT_HOURS, type BusinessHours } from './engine/hours.js';
import type { EngineRule } from './engine/evaluate-rules.js';

export interface PanelSupportConfig {
  signature: string;
  redeemLink: string | null;
  profileLink: string | null;
  privacyLink: string | null;
  mailFrom: string | null;
  /** Where a member's Reply goes (own setting, else the brand's support address, else the From). */
  replyTo: string | null;
  replyDomain: string | null;
}

export interface SupportConfig {
  slaHours: Record<string, number>;
  hcpSlaHours: number;
  businessHours: BusinessHours;
  holidays: string[];
  replyDelaySeconds: number;
  autoCloseHours: number;
  reopenDays: number;
  ticketsPerMemberPerDay: number;
  lockMinutes: number;
  reminderHours: number;
  alertEmails: string[];
  panels: Record<string, PanelSupportConfig>;
}

export const DEFAULT_CONFIG: Omit<SupportConfig, 'panels'> = {
  slaHours: { '1': 4, '2': 8, '3': 24, '4': 24, '5': 48 },
  hcpSlaHours: 8,
  businessHours: DEFAULT_HOURS,
  holidays: [],
  replyDelaySeconds: 0,
  autoCloseHours: 72,
  reopenDays: 7,
  ticketsPerMemberPerDay: 5,
  lockMinutes: 10,
  reminderHours: 48,
  alertEmails: [],
};

export interface IntentRow {
  code: string;
  name: string;
  category: string;
  subCategory: string;
  panelScope: string[];
  memberLabelEn: string;
  memberLabelHi: string | null;
  active: boolean;
  sortOrder: number;
}

export interface StoredRule extends EngineRule {
  intentCode: string;
  panelScope: string[];
  active: boolean;
  version: number;
}

const SETTINGS_TTL = 30_000;
const BANK_TTL = 60_000;

/**
 * The support module's data access with short caches (switches and settings 30 s, rules and the keyword bank 60 s,
 * spec 17.2). Any admin save calls `clearCache()`, so changes apply at once. Loads the starter bank into an empty
 * database on start.
 */
@Injectable()
export class SupportStore implements OnApplicationBootstrap {
  private readonly log = new Logger('Support');
  private switchCache: { at: number; value: Switches } | null = null;
  private configCache: { at: number; value: SupportConfig } | null = null;
  private bankCache = new Map<string, { at: number; value: Bank }>();
  private rulesCache: { at: number; value: StoredRule[] } | null = null;
  private intentsCache: { at: number; value: IntentRow[] } | null = null;

  constructor(
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    readonly panels: PanelDirectory,
  ) {}

  get pool() {
    return this.database.pool;
  }

  get db() {
    return this.database.db;
  }

  async onApplicationBootstrap() {
    try {
      await this.ensureDefaults();
    } catch (e) {
      this.log.error(`Could not load the starter support bank: ${(e as Error).message}`);
    }
  }

  clearCache() {
    this.switchCache = null;
    this.configCache = null;
    this.bankCache.clear();
    this.rulesCache = null;
    this.intentsCache = null;
  }

  /** Loads the starter bank (spec 2, 7, 8) into an empty bank, once. Panels added later get templates on demand. */
  async ensureDefaults(): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(4206742077)`);
      const [{ n }] = (await tx.select({ n: sql<number>`count(*)::int` }).from(supportIntents)) as [
        { n: number },
      ];
      if (n > 0) return false;
      await tx.insert(supportIntents).values(
        BANK_INTENTS.map((i) => ({
          code: i.code,
          name: i.name,
          category: i.category,
          subCategory: i.subCategory,
          panelScope: i.panelScope,
          memberLabelEn: i.labelEn,
          memberLabelHi: null,
          sortOrder: i.sortOrder,
        })),
      );
      await tx
        .insert(supportIntentKeywords)
        .values(
          BANK_KEYWORDS.map(([intentCode, keyword, weight, language]) => ({
            intentCode,
            keyword,
            weight,
            language,
          })),
        )
        .onConflictDoNothing();
      await tx
        .insert(supportSynonyms)
        .values(BANK_SYNONYMS.map(([word, mapsTo]) => ({ word, mapsTo })))
        .onConflictDoNothing();
      await tx
        .insert(supportSensitiveWords)
        .values(BANK_SENSITIVE.map(([word, language]) => ({ word, language })))
        .onConflictDoNothing();
      await tx.insert(supportRules).values(
        BANK_RULES.map((r) => ({
          id: r.id,
          intentCode: r.intentCode,
          panelScope: r.panelScope ?? ['t2o', 'mfr', 'mho'],
          priority: r.priority,
          conditions: r.conditions,
          actionCode: r.actionCode,
          actionValue: r.actionValue ?? null,
          templateKey: r.templateKey,
          failTemplateKey: r.failTemplateKey ?? 'TPL-ESCALATED',
          nextStatus: r.nextStatus ?? 'AUTO_REPLIED',
          note: r.note ?? '',
        })),
      );
      await tx
        .insert(supportActionLimits)
        .values(BANK_LIMITS.map((l) => ({ ...l, panel: '' })))
        .onConflictDoNothing();
      await tx
        .insert(supportReadyReplies)
        .values(BANK_READY_REPLIES.map((r) => ({ ...r, panel: '', language: 'en' })));
      const codes = this.panels.codes();
      await tx
        .insert(supportTemplates)
        .values(codes.flatMap((p) => starterTemplates(p)))
        .onConflictDoNothing();
      await tx
        .insert(supportFaqArticles)
        .values(codes.flatMap((panel) => BANK_FAQ.map((f) => ({ ...f, panel, language: 'en' }))));
      this.log.log(
        `Loaded the starter support bank: ${BANK_INTENTS.length} intents, ${BANK_RULES.length} rules`,
      );
      return true;
    });
  }

  /** Starter templates for a panel that has none yet (a panel added after the bank was loaded). */
  async ensurePanelTemplates(panel: string) {
    const [{ n }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportTemplates)
      .where(eq(supportTemplates.panel, panel))) as [{ n: number }];
    if (n === 0) await this.db.insert(supportTemplates).values(starterTemplates(panel)).onConflictDoNothing();
  }

  // ---- switches ------------------------------------------------------------------------------------------------

  async switchRows(): Promise<
    (SwitchRow & { id: string; reason: string | null; updatedBy: string | null; updatedAt: Date })[]
  > {
    return this.db.select().from(supportAutomationSettings).orderBy(asc(supportAutomationSettings.scope));
  }

  async switches(fresh = false): Promise<Switches> {
    if (!fresh && this.switchCache && Date.now() - this.switchCache.at < SETTINGS_TTL)
      return this.switchCache.value;
    const value = indexSwitches(await this.switchRows());
    this.switchCache = { at: Date.now(), value };
    return value;
  }

  // ---- settings ------------------------------------------------------------------------------------------------

  async config(): Promise<SupportConfig> {
    if (this.configCache && Date.now() - this.configCache.at < SETTINGS_TTL) return this.configCache.value;
    const rows = await this.db.select().from(supportSettings);
    const general = (rows.find((r) => r.key === 'general')?.value ?? {}) as Partial<SupportConfig>;
    const brands = await this.db.select().from(brandSettings);
    const panels: Record<string, PanelSupportConfig> = {};
    for (const p of this.panels.all()) {
      const b = brands.find((x) => x.panel === p.code);
      const site = b?.origins[0] ? `https://${b.origins[0]}` : null;
      const own = (general.panels?.[p.code] ?? {}) as Partial<PanelSupportConfig>;
      panels[p.code] = {
        signature: own.signature?.trim() || `Team ${b?.displayName ?? p.name} Support`,
        redeemLink: own.redeemLink || site,
        profileLink: own.profileLink || site,
        privacyLink: own.privacyLink || b?.privacyUrl || site,
        mailFrom:
          own.mailFrom || (b?.supportEmail ? `Team ${b.displayName} Support <${b.supportEmail}>` : null),
        replyTo: null,
        replyDomain: own.replyDomain || null,
      };
      panels[p.code]!.replyTo = resolveReplyTo({
        own: own.replyTo,
        brandSupportEmail: b?.supportEmail,
        mailFrom: panels[p.code]!.mailFrom,
      });
    }
    const value: SupportConfig = { ...DEFAULT_CONFIG, ...general, panels };
    this.configCache = { at: Date.now(), value };
    return value;
  }

  async rawGeneral(): Promise<{ value: Record<string, unknown>; version: number }> {
    const row = await this.db.query.supportSettings.findFirst({ where: eq(supportSettings.key, 'general') });
    return { value: (row?.value ?? {}) as Record<string, unknown>, version: row?.version ?? 0 };
  }

  async setting<T>(key: string): Promise<{ value: T | null; secret: string | null; version: number }> {
    const row = await this.db.query.supportSettings.findFirst({ where: eq(supportSettings.key, key) });
    return {
      value: (row?.value as T | undefined) ?? null,
      secret: row?.secretEnc ? this.crypto.decrypt(row.secretEnc) : null,
      version: row?.version ?? 0,
    };
  }

  async saveSetting(key: string, value: unknown, actor: string | null, secret?: string | null) {
    const enc = secret === undefined ? undefined : secret === null ? null : this.crypto.encrypt(secret);
    await this.db
      .insert(supportSettings)
      .values({ key, value, secretEnc: enc ?? null, updatedBy: actor })
      .onConflictDoUpdate({
        target: supportSettings.key,
        set: {
          value,
          ...(enc !== undefined ? { secretEnc: enc } : {}),
          version: sql`${supportSettings.version} + 1`,
          updatedBy: actor,
          updatedAt: new Date(),
        },
      });
    this.clearCache();
  }

  // ---- bank ----------------------------------------------------------------------------------------------------

  async intents(): Promise<IntentRow[]> {
    if (this.intentsCache && Date.now() - this.intentsCache.at < BANK_TTL) return this.intentsCache.value;
    const value = await this.db
      .select()
      .from(supportIntents)
      .orderBy(asc(supportIntents.sortOrder), asc(supportIntents.code));
    this.intentsCache = { at: Date.now(), value };
    return value;
  }

  async intentsFor(panel: string): Promise<IntentRow[]> {
    return (await this.intents()).filter((i) => i.active && i.panelScope.includes(panel));
  }

  async bank(panel: string): Promise<Bank> {
    const hit = this.bankCache.get(panel);
    if (hit && Date.now() - hit.at < BANK_TTL) return hit.value;
    const intents = await this.intentsFor(panel);
    const codes = new Set(intents.map((i) => i.code));
    const [kws, syns, sens] = await Promise.all([
      this.db.select().from(supportIntentKeywords),
      this.db.select().from(supportSynonyms),
      this.db.select().from(supportSensitiveWords),
    ]);
    const keywordsByIntent = new Map<string, Keyword[]>();
    for (const k of kws) {
      if (!codes.has(k.intentCode)) continue;
      keywordsByIntent.set(k.intentCode, [
        ...(keywordsByIntent.get(k.intentCode) ?? []),
        { keyword: k.keyword, weight: k.weight },
      ]);
    }
    const value: Bank = {
      synonyms: sortSynonyms(syns),
      sensitiveWords: sens.map((s) => s.word),
      categoryMap: new Map(intents.map((i) => [categoryKey(i.category, i.subCategory), i.code])),
      keywordsByIntent,
      topIntents: await this.topIntents(
        panel,
        intents.map((i) => i.code),
      ),
    };
    this.bankCache.set(panel, { at: Date.now(), value });
    return value;
  }

  /** The panel's five most common intents of the last 30 days, topped up from the usual ones (clarify menu). */
  private async topIntents(panel: string, allowed: string[]): Promise<string[]> {
    const rows = await this.db
      .select({ code: supportTickets.intentCode, n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(
        and(
          eq(supportTickets.panel, panel),
          sql`${supportTickets.intentCode} is not null`,
          sql`${supportTickets.createdAt} > now() - interval '30 days'`,
        ),
      )
      .groupBy(supportTickets.intentCode)
      .orderBy(desc(sql`count(*)`))
      .limit(5);
    const out = rows.map((r) => r.code!).filter((c) => allowed.includes(c));
    for (const c of ['R2', 'R1', 'S3', 'A1', 'S4', 'R3'])
      if (out.length < 5 && allowed.includes(c) && !out.includes(c)) out.push(c);
    return out.slice(0, 5);
  }

  async allRules(): Promise<StoredRule[]> {
    if (this.rulesCache && Date.now() - this.rulesCache.at < BANK_TTL) return this.rulesCache.value;
    const rows = await this.db
      .select()
      .from(supportRules)
      .orderBy(asc(supportRules.priority), asc(supportRules.id));
    const value = rows.map((r) => ({
      id: r.id,
      intentCode: r.intentCode,
      panelScope: r.panelScope,
      priority: r.priority,
      conditions: r.conditions as RuleCondition[],
      actionCode: r.actionCode,
      actionValue: r.actionValue,
      templateKey: r.templateKey,
      failTemplateKey: r.failTemplateKey,
      nextStatus: r.nextStatus,
      active: r.active,
      version: r.version,
    }));
    this.rulesCache = { at: Date.now(), value };
    return value;
  }

  async rulesFor(intent: string, panel: string): Promise<StoredRule[]> {
    return (await this.allRules()).filter(
      (r) => r.active && r.intentCode === intent && r.panelScope.includes(panel),
    );
  }

  /**
   * A random active version of a template for this panel and language (English when the language has none yet),
   * skipping the version this member got last time, so two replies never read the same (spec 16.4).
   */
  async pickTemplate(key: string, panel: string, language: string, memberId: string) {
    await this.ensurePanelTemplates(panel);
    const rows = await this.db
      .select()
      .from(supportTemplates)
      .where(
        and(
          eq(supportTemplates.templateKey, key),
          eq(supportTemplates.panel, panel),
          eq(supportTemplates.active, true),
        ),
      );
    let pool = rows.filter((r) => r.language === language);
    if (!pool.length) pool = rows.filter((r) => r.language === 'en');
    if (!pool.length) return null;
    if (pool.length > 1) {
      const [last] = await this.db
        .select({ v: supportMessages.templateVariant })
        .from(supportMessages)
        .innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
        .where(
          and(
            eq(supportTickets.panel, panel),
            eq(supportTickets.memberId, memberId),
            eq(supportMessages.templateKey, key),
          ),
        )
        .orderBy(desc(supportMessages.id))
        .limit(1);
      if (last?.v != null) {
        const other = pool.filter((r) => r.variantNo !== last.v);
        if (other.length) pool = other;
      }
    }
    return pool[Math.floor(Math.random() * pool.length)]!;
  }

  // ---- versions ------------------------------------------------------------------------------------------------

  async recordVersion(
    entity: string,
    entityId: string,
    version: number,
    data: unknown,
    actor: string | null,
    reason?: string | null,
  ) {
    await this.db
      .insert(supportVersions)
      .values({ entity, entityId, version, data, actorId: actor, reason: reason ?? null });
  }

  async versions(entity: string, entityId: string) {
    return this.db
      .select()
      .from(supportVersions)
      .where(and(eq(supportVersions.entity, entity), eq(supportVersions.entityId, entityId)))
      .orderBy(desc(supportVersions.version), desc(supportVersions.id))
      .limit(50);
  }
}

export function starterTemplates(panel: string) {
  return Object.keys(BANK_TEMPLATES).flatMap((templateKey) =>
    ([1, 2] as const).map((variantNo) => ({
      templateKey,
      panel,
      language: 'en',
      variantNo,
      ...templateBody(templateKey, variantNo),
    })),
  );
}

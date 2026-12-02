import { Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import {
  RuleCondition,
  SupportFaqInput,
  SupportIntentInput,
  SupportKeywordInput,
  SupportRuleInput,
  SupportSynonymInput,
  SupportTemplateInput,
  SupportWordInput,
  type SUPPORT_IMPORT_KINDS,
} from '@madp/contracts';
import { z, type ZodType } from 'zod';
import {
  supportFaqArticles,
  supportIntentKeywords,
  supportIntents,
  supportRules,
  supportSensitiveWords,
  supportSynonyms,
  supportTemplates,
  supportVersions,
} from '../db/schema.js';
import { SupportStore } from './support-store.js';
import { detectIntent } from './engine/detect-intent.js';
import { knownFields, RULE_FIELDS } from './engine/context.js';
import { placeholders, parseTemplate } from './engine/template.js';

export type ImportKind = (typeof SUPPORT_IMPORT_KINDS)[number];

/** A small RFC 4180 CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

/** Rows as objects keyed by the header row (lower case). */
export function csvObjects(text: string): { header: string[]; rows: Record<string, string>[] } {
  const all = parseCsv(text);
  const header = (all[0] ?? []).map((h) => h.trim().toLowerCase());
  return {
    header,
    rows: all.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()]))),
  };
}

const scope = (v: string) =>
  v
    .split(/[,;|]/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
const unescape = (v: string) => v.replace(/\\n/g, '\n');

interface RowResult {
  row: number;
  ok: boolean;
  key: string;
  errors: string[];
  change?: 'new' | 'update' | 'same';
}

const HEADERS: Record<ImportKind, string[]> = {
  intents: ['intent_code', 'name', 'category', 'sub_category', 'panel_scope', 'member_label_en'],
  keywords: ['intent_code', 'keyword'],
  synonyms: ['word', 'maps_to'],
  rules: ['rule_id', 'intent_code', 'panel_scope', 'priority', 'conditions_json', 'template_key'],
  templates: ['template_key', 'panel_code', 'language', 'variant_no', 'subject', 'body'],
  faq: ['panel_code', 'language', 'topic', 'title', 'body'],
  sensitive: ['word'],
};

/**
 * The bank import (spec 19.3): CSV files in the formats of the content packs, checked row by row. A dry run shows
 * what would change and every error; saving writes only when no row has an error, in one transaction, and records
 * a version of every rule and template it changes.
 */
@Injectable()
export class SupportImporter {
  constructor(private readonly store: SupportStore) {}

  private get db() {
    return this.store.db;
  }

  async run(kind: ImportKind, csv: string, dryRun: boolean, actor: string) {
    const { header, rows } = csvObjects(csv);
    const missing = HEADERS[kind].filter((h) => !header.includes(h));
    if (missing.length)
      return {
        ok: false,
        saved: false,
        total: rows.length,
        errors: 1,
        results: [{ row: 1, ok: false, key: 'header', errors: [`Missing columns: ${missing.join(', ')}`] }],
      };
    if (rows.length > 5000)
      return {
        ok: false,
        saved: false,
        total: rows.length,
        errors: 1,
        results: [{ row: 1, ok: false, key: 'file', errors: ['At most 5,000 rows per file'] }],
      };
    const panels = this.store.panels.codes();
    const intents = new Set((await this.store.intents()).map((i) => i.code));
    const fields = new Set(knownFields());
    const parsed: { r: RowResult; value: unknown }[] = [];
    const check = <T>(schema: ZodType<T>, v: unknown, r: RowResult): T | null => {
      const out = schema.safeParse(v);
      if (!out.success)
        r.errors.push(...out.error.issues.map((i) => `${i.path.join('.') || 'value'}: ${i.message}`));
      return out.success ? out.data : null;
    };
    rows.forEach((raw, i) => {
      const r: RowResult = { row: i + 2, ok: true, key: '', errors: [] };
      let value: unknown = null;
      switch (kind) {
        case 'intents': {
          r.key = raw.intent_code!;
          const ps = scope(raw.panel_scope!);
          for (const p of ps) if (!panels.includes(p)) r.errors.push(`Unknown panel "${p}"`);
          value = check(
            SupportIntentInput,
            {
              code: raw.intent_code,
              name: raw.name,
              category: raw.category,
              subCategory: raw.sub_category,
              panelScope: ps,
              memberLabelEn: raw.member_label_en,
              memberLabelHi: raw.member_label_hi || null,
            },
            r,
          );
          if (value) intents.add(raw.intent_code!);
          break;
        }
        case 'keywords':
          r.key = `${raw.intent_code} · ${raw.keyword}`;
          value = check(
            SupportKeywordInput,
            {
              intentCode: raw.intent_code,
              keyword: raw.keyword,
              language: raw.language || 'en',
              weight: raw.weight ? Number(raw.weight) : 2,
            },
            r,
          );
          if (!intents.has(raw.intent_code!)) r.errors.push(`Unknown intent "${raw.intent_code}"`);
          break;
        case 'synonyms':
          r.key = raw.word!;
          value = check(SupportSynonymInput, { word: raw.word, mapsTo: raw.maps_to }, r);
          break;
        case 'sensitive':
          r.key = raw.word!;
          value = check(SupportWordInput, { word: raw.word, language: raw.language || 'en' }, r);
          break;
        case 'rules': {
          r.key = raw.rule_id!;
          let conditions: unknown = null;
          try {
            conditions = JSON.parse(raw.conditions_json || '[]');
          } catch {
            r.errors.push('conditions_json is not valid JSON');
          }
          const conds = check(z.array(RuleCondition), conditions ?? [], r) ?? [];
          for (const c of conds)
            if (!(RULE_FIELDS as readonly string[]).includes(c.field) && !c.field.startsWith('ticket.'))
              r.errors.push(`Unknown field "${c.field}"`);
          const ps = scope(raw.panel_scope!);
          for (const p of ps) if (!panels.includes(p)) r.errors.push(`Unknown panel "${p}"`);
          if (!intents.has(raw.intent_code!)) r.errors.push(`Unknown intent "${raw.intent_code}"`);
          const av = raw.action_value ?? '';
          value = check(
            SupportRuleInput,
            {
              id: raw.rule_id,
              intentCode: raw.intent_code,
              panelScope: ps,
              priority: Number(raw.priority),
              conditions: conds,
              actionCode: raw.action_code || null,
              actionValue: av === '' ? null : /^\d+$/.test(av) ? Number(av) : av,
              templateKey: raw.template_key,
              failTemplateKey: raw.fail_template_key || 'TPL-ESCALATED',
              nextStatus: raw.next_status || 'AUTO_REPLIED',
              active: raw.active ? raw.active !== 'false' && raw.active !== '0' : true,
              note: raw.note ?? '',
            },
            r,
          );
          break;
        }
        case 'templates': {
          r.key = `${raw.template_key} · ${raw.panel_code} · ${raw.language} · ${raw.variant_no}`;
          const panel = (raw.panel_code ?? '').toLowerCase();
          if (!panels.includes(panel)) r.errors.push(`Unknown panel "${raw.panel_code}"`);
          const v = check(
            SupportTemplateInput,
            {
              templateKey: raw.template_key,
              panel,
              language: raw.language,
              variantNo: Number(raw.variant_no),
              subject: unescape(raw.subject!),
              body: unescape(raw.body!),
            },
            r,
          );
          if (v) {
            try {
              parseTemplate(v.subject);
              parseTemplate(v.body);
              for (const f of [...placeholders(v.subject), ...placeholders(v.body)])
                if (!fields.has(f)) r.errors.push(`Unknown placeholder {{${f}}}`);
            } catch (e) {
              r.errors.push((e as Error).message);
            }
          }
          value = v;
          break;
        }
        case 'faq': {
          r.key = `${raw.panel_code} · ${raw.title}`;
          const panel = (raw.panel_code ?? '').toLowerCase();
          if (!panels.includes(panel)) r.errors.push(`Unknown panel "${raw.panel_code}"`);
          value = check(
            SupportFaqInput,
            {
              panel,
              language: raw.language,
              topic: raw.topic,
              title: raw.title,
              body: unescape(raw.body!),
              keywords: scope(raw.keywords ?? ''),
            },
            r,
          );
          break;
        }
      }
      r.ok = r.errors.length === 0;
      parsed.push({ r, value });
    });
    const errors = parsed.filter((p) => !p.r.ok).length;
    if (dryRun || errors)
      return { ok: errors === 0, saved: false, total: rows.length, errors, results: parsed.map((p) => p.r) };
    await this.save(
      kind,
      parsed.map((p) => p.value),
      actor,
    );
    this.store.clearCache();
    return { ok: true, saved: true, total: rows.length, errors: 0, results: parsed.map((p) => p.r) };
  }

  private async save(kind: ImportKind, values: unknown[], actor: string) {
    await this.db.transaction(async (tx) => {
      for (const v of values) {
        switch (kind) {
          case 'intents': {
            const i = v as z.infer<typeof SupportIntentInput>;
            await tx
              .insert(supportIntents)
              .values({ ...i, memberLabelHi: i.memberLabelHi ?? null, updatedBy: actor })
              .onConflictDoUpdate({
                target: supportIntents.code,
                set: {
                  ...i,
                  memberLabelHi: i.memberLabelHi ?? null,
                  version: sql`${supportIntents.version} + 1`,
                  updatedBy: actor,
                  updatedAt: new Date(),
                },
              });
            break;
          }
          case 'keywords': {
            const k = v as z.infer<typeof SupportKeywordInput>;
            await tx
              .insert(supportIntentKeywords)
              .values(k)
              .onConflictDoUpdate({
                target: [
                  supportIntentKeywords.intentCode,
                  supportIntentKeywords.keyword,
                  supportIntentKeywords.language,
                ],
                set: { weight: k.weight },
              });
            break;
          }
          case 'synonyms': {
            const s = v as z.infer<typeof SupportSynonymInput>;
            await tx
              .insert(supportSynonyms)
              .values(s)
              .onConflictDoUpdate({ target: supportSynonyms.word, set: { mapsTo: s.mapsTo } });
            break;
          }
          case 'sensitive': {
            const s = v as z.infer<typeof SupportWordInput>;
            await tx.insert(supportSensitiveWords).values(s).onConflictDoNothing();
            break;
          }
          case 'rules': {
            const r = v as SupportRuleInput;
            const row = {
              id: r.id,
              intentCode: r.intentCode,
              panelScope: r.panelScope,
              priority: r.priority,
              conditions: r.conditions,
              actionCode: r.actionCode,
              actionValue: r.actionValue == null ? null : String(r.actionValue),
              templateKey: r.templateKey,
              failTemplateKey: r.failTemplateKey,
              nextStatus: r.nextStatus,
              active: r.active,
              note: r.note,
              updatedBy: actor,
            };
            const [saved] = await tx
              .insert(supportRules)
              .values(row)
              .onConflictDoUpdate({
                target: supportRules.id,
                set: { ...row, version: sql`${supportRules.version} + 1`, updatedAt: new Date() },
              })
              .returning();
            await tx
              .insert(supportVersions)
              .values({
                entity: 'rule',
                entityId: r.id,
                version: saved!.version,
                data: saved!,
                actorId: actor,
                reason: 'CSV import',
              });
            break;
          }
          case 'templates': {
            const t = v as z.infer<typeof SupportTemplateInput>;
            const row = {
              templateKey: t.templateKey,
              panel: t.panel,
              language: t.language,
              variantNo: t.variantNo,
              subject: t.subject,
              body: t.body,
              active: t.active,
              updatedBy: actor,
            };
            const [saved] = await tx
              .insert(supportTemplates)
              .values(row)
              .onConflictDoUpdate({
                target: [
                  supportTemplates.templateKey,
                  supportTemplates.panel,
                  supportTemplates.language,
                  supportTemplates.variantNo,
                ],
                set: {
                  subject: t.subject,
                  body: t.body,
                  active: t.active,
                  updatedBy: actor,
                  version: sql`${supportTemplates.version} + 1`,
                  updatedAt: new Date(),
                },
              })
              .returning();
            await tx
              .insert(supportVersions)
              .values({
                entity: 'template',
                entityId: saved!.id,
                version: saved!.version,
                data: saved!,
                actorId: actor,
                reason: 'CSV import',
              });
            break;
          }
          case 'faq': {
            const f = v as z.infer<typeof SupportFaqInput>;
            const existing = await tx.query.supportFaqArticles.findFirst({
              where: and(
                eq(supportFaqArticles.panel, f.panel),
                eq(supportFaqArticles.language, f.language),
                eq(supportFaqArticles.title, f.title),
              ),
            });
            if (existing)
              await tx
                .update(supportFaqArticles)
                .set({ ...f, updatedBy: actor, updatedAt: new Date() })
                .where(eq(supportFaqArticles.id, existing.id));
            else await tx.insert(supportFaqArticles).values({ ...f, updatedBy: actor });
            break;
          }
        }
      }
    });
  }

  /**
   * Replay test (spec 14, 19.4): real member questions from Pack 1 with the intent a person picked, run through intent
   * detection. Columns: panel_code, category, sub_category, message, expected_intent. Nothing is saved.
   */
  async replay(csv: string, actor: string) {
    const { header, rows } = csvObjects(csv);
    for (const h of ['message', 'expected_intent'])
      if (!header.includes(h)) return { ok: false, error: `Missing column ${h}` };
    const results: {
      row: number;
      panel: string;
      expected: string;
      got: string;
      result: string;
      ok: boolean;
      message: string;
    }[] = [];
    for (const [i, r] of rows.slice(0, 20_000).entries()) {
      const panel = (r.panel_code || this.store.panels.codes()[0] || 't2o').toLowerCase();
      const bank = await this.store.bank(panel);
      const d = detectIntent(
        { message: r.message, category: r.category || null, subCategory: r.sub_category || null },
        bank,
      );
      const got = d.result === 'MATCH' ? d.intent : d.result;
      const expected = (r.expected_intent ?? '').toUpperCase();
      results.push({
        row: i + 2,
        panel,
        expected,
        got,
        result: d.result,
        ok: got === expected,
        message: (r.message ?? '').slice(0, 200),
      });
    }
    const total = results.length;
    const right = results.filter((r) => r.ok).length;
    const byIntent = new Map<string, { total: number; right: number }>();
    for (const r of results) {
      const x = byIntent.get(r.expected) ?? { total: 0, right: 0 };
      x.total++;
      if (r.ok) x.right++;
      byIntent.set(r.expected, x);
    }
    const accuracy = total ? Math.round((right / total) * 1000) / 10 : null;
    await this.store.saveSetting('replay.last', { accuracy, total, at: new Date().toISOString() }, actor);
    return {
      ok: true,
      total,
      right,
      accuracy,
      target: 90,
      clarify: results.filter((r) => r.result === 'CLARIFY').length,
      none: results.filter((r) => r.result === 'NONE').length,
      byIntent: [...byIntent.entries()]
        .map(([intent, v]) => ({ intent, ...v, accuracy: Math.round((v.right / v.total) * 1000) / 10 }))
        .sort((a, b) => a.accuracy - b.accuracy),
      wrong: results.filter((r) => !r.ok).slice(0, 300),
    };
  }

  /** The ready-for-launch check of spec 19.4, as far as MADP can tell from the bank itself. */
  async launchCheck() {
    const panels = this.store.panels.codes();
    const intents = (await this.store.intents()).filter((i) => i.active);
    const rules = (await this.store.allRules()).filter((r) => r.active);
    const templates = await this.db.select().from(supportTemplates).where(eq(supportTemplates.active, true));
    const fields = new Set(knownFields());
    const noCatchAll: string[] = [];
    for (const i of intents)
      for (const p of i.panelScope) {
        const rs = rules.filter((r) => r.intentCode === i.code && r.panelScope.includes(p));
        if (!rs.some((r) => r.conditions.length === 0)) noCatchAll.push(`${i.code} (${p})`);
      }
    const used = new Set(rules.flatMap((r) => [r.templateKey, r.failTemplateKey]));
    const missingTemplates: string[] = [];
    const fewVariants: string[] = [];
    const noHindi: string[] = [];
    for (const key of used)
      for (const p of panels) {
        const en = templates.filter((t) => t.templateKey === key && t.panel === p && t.language === 'en');
        if (!en.length) missingTemplates.push(`${key} (${p})`);
        else if (en.length < 2) fewVariants.push(`${key} (${p})`);
        if (!templates.some((t) => t.templateKey === key && t.panel === p && t.language === 'hi'))
          noHindi.push(`${key} (${p})`);
      }
    const badPlaceholders: string[] = [];
    for (const t of templates)
      for (const f of [...placeholders(t.subject), ...placeholders(t.body)])
        if (!fields.has(f)) badPlaceholders.push(`${t.templateKey} (${t.panel}/${t.language}): {{${f}}}`);
    const [{ n: sensitive }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportSensitiveWords)) as [{ n: number }];
    const limits = await this.store.setting<{ by: string; at: string }>('limits.signoff');
    const replay = await this.store.setting<{ accuracy: number | null; total: number; at: string }>(
      'replay.last',
    );
    return {
      checks: [
        {
          key: 'catch_all',
          ok: noCatchAll.length === 0,
          label: 'Every intent ends with a catch-all rule on every panel',
          detail: noCatchAll.slice(0, 50),
        },
        {
          key: 'templates',
          ok: missingTemplates.length === 0,
          label: 'Every template the rules use exists for every panel',
          detail: missingTemplates.slice(0, 50),
        },
        {
          key: 'variants',
          ok: fewVariants.length === 0,
          label: 'At least 2 versions of every template',
          detail: fewVariants.slice(0, 50),
        },
        {
          key: 'hindi',
          ok: noHindi.length === 0,
          label: 'Hindi versions written by a native writer',
          detail: noHindi.slice(0, 50),
        },
        {
          key: 'placeholders',
          ok: badPlaceholders.length === 0,
          label: 'Every placeholder exists in the data map',
          detail: badPlaceholders.slice(0, 50),
        },
        {
          key: 'sensitive',
          ok: sensitive > 0,
          label: 'Sensitive words loaded',
          detail: [`${sensitive} words`],
        },
        {
          key: 'limits',
          ok: !!limits.value,
          label: 'Action limits signed off by finance (Pack 6)',
          detail: limits.value ? [`${limits.value.by} on ${limits.value.at.slice(0, 10)}`] : [],
        },
        {
          key: 'replay',
          ok: (replay.value?.accuracy ?? 0) >= 90,
          label: 'At least 90% of Pack 1 questions map to the right intent (replay test)',
          detail: replay.value
            ? [`${replay.value.accuracy ?? 0}% of ${replay.value.total} on ${replay.value.at.slice(0, 10)}`]
            : ['Not run yet'],
        },
      ],
    };
  }
}

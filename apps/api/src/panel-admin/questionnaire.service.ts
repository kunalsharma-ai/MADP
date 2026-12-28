import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  BuilderSource,
  checkDraft,
  planWrites,
  specFromSource,
  type BuilderQuestion,
  type DraftCreate,
  type DraftReview,
  type DraftSpec,
  type DraftUpdate,
  type PanelCode,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { Database } from '../db/database.js';
import { questionnaireDrafts } from '../db/schema.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { bankProfiles, PanelAdminService, type BankProfile } from './panel-admin.service.js';

type Row = Record<string, unknown>;
/** Most questions one draft reads from the panel, and how many at the same time. */
const MAX_QUESTIONS = 1000;
const READ_AT_ONCE = 6;
/** A question with more options than this keeps a sample in the builder (see `question`). */
const MAX_OPTIONS = 6000;
const SAMPLE_OPTIONS = 300;
/** How long the builder waits for a live panel's profile list before using MADP's copy. */
const PAGES_WAIT_MS = 15_000;
type Draft = typeof questionnaireDrafts.$inferSelect;
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const low = (v: unknown) => str(v).trim().toLowerCase();
/** JSON with sorted keys: Postgres jsonb does not keep key order, so plain JSON.stringify can't compare. */
const byWording = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .filter((k) => (v as Row)[k] !== undefined)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((v as Row)[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null);

/**
 * Questionnaire builder (spec screens 11 and 12). Reads one panel profile through the panel's admin API (the profile
 * list for its id, the bank export for its pages, questions and options), keeps the change as a MADP draft, and after
 * a second admin's approval writes it with the existing admin routes: question, question options, profile pages.
 * Nothing reaches the panel before approval, and apply refuses a profile that changed since the draft started.
 */
@Injectable()
export class QuestionnaireService {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  private mode(panel: PanelCode) {
    return this.registry.get(panel).dataMode;
  }

  /**
   * The profile as the panel has it now. Only what this profile needs is read: its pages, and each question it asks
   * (with its parents) one by one, six at a time. The whole bank export (about 300k options) is never read here;
   * "Add a question" lists the bank from MADP's short summary of it.
   */
  async source(panel: PanelCode, actor: string, category: string, slug: string, fresh = false): Promise<BuilderSource> {
    // apply's drift check needs no bank list, so it never waits on the summary
    const summaryRead = fresh ? Promise.resolve(null) : this.panel.bankSummary(panel, actor);
    summaryRead.catch(() => undefined); // awaited below; never an unhandled rejection meanwhile
    const profiles = await this.panel.call<Row[]>(panel, actor, 'GET', R.profiles, { category });
    const listed = profiles.find((p) => low(p.slug) === slug && low(p.category) === category);
    // A profile just added from MADP (contract 1.10.0) is switched off and has no questions yet. The admin list says
    // so, and its pages are not read at all: the members' read route doesn't list a switched-off profile, and waiting
    // for a newer bank copy after the add could take longer than the gateway allows.
    const empty = listed && Number(listed.questions) === 0;
    const [prof, summary] = await Promise.all([
      listed && !empty ? this.profilePages(panel, actor, category, slug, fresh) : Promise.resolve(null),
      summaryRead,
    ]);
    const pagesOf: BankProfile | null =
      prof ?? (empty ? { slug, category, name: str(listed.name), isActive: listed.isActive !== false, pages: [] } : null);
    if (!listed || !pagesOf) throw new NotFoundException({ code: 'not_found', message: `No ${category} profile ${slug} on ${panel.toUpperCase()}` });
    const pages = pagesOf.pages;
    const asked = new Set(pages.flatMap((p) => p.questions));
    const questions = await this.readQuestions(panel, actor, asked, {}, fresh);
    const bankList = (summary?.overview.questions ?? [])
      .filter((q) => q.name && q.active && q.category.includes(category) && !asked.has(q.name))
      .map((q) => ({ name: q.name, label: q.label, type: q.type }))
      // A to Z by the wording the admin reads, not by the key (Kunal, 28 Dec 2026)
      .sort((a, b) => byWording(a.label || a.name, b.label || b.name) || byWording(a.name, b.name));
    return BuilderSource.parse({
      panel,
      profileId: str(listed.id),
      slug,
      category,
      name: pagesOf.name,
      isActive: listed.isActive !== undefined ? listed.isActive !== false : pagesOf.isActive,
      pages,
      questions,
      bank: bankList,
      exportedAt: summary ? new Date(summary.at).toISOString() : null,
    });
  }

  /**
   * A profile's pages. A live panel's read route (GET /profile) lists just the profiles, so that is asked first; a
   * panel without it falls back to the bank summary (or, for apply's drift check, a fresh export).
   */
  private async profilePages(panel: PanelCode, actor: string, category: string, slug: string, fresh: boolean): Promise<BankProfile | null> {
    const slot = this.registry.get(panel);
    if (slot.dataMode === 'live') {
      let timer: NodeJS.Timeout | undefined;
      try {
        const list = await Promise.race([
          slot.connector.listQuestionnaires(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('slow')), PAGES_WAIT_MS);
          }),
        ]);
        const p = list.find((x) => low(x.slug) === slug && low(x.sourceCategory) === category);
        if (p)
          return {
            slug,
            category,
            name: p.name,
            isActive: true,
            pages: p.pages.map((pg) => ({ title: str(pg[0]), questions: pg.slice(1).map(low).filter(Boolean) })),
          };
      } catch {
        // the read route is slow or missing: the admin route's copy below answers instead
      } finally {
        clearTimeout(timer);
      }
    }
    const profiles = fresh
      ? bankProfiles((await this.panel.bankExport<{ Profile?: Row[] }>(panel, actor, { fresh: true })).Profile)
      : (await this.panel.bankSummary(panel, actor, { current: true })).profiles;
    return profiles.find((p) => p.slug === slug && p.category === category) ?? null;
  }

  /**
   * The named questions with their options (GET /questions/:name), and the parents they depend on, six at a time.
   * Questions already in `have` are not read again. A name the panel doesn't know is left out.
   */
  private async readQuestions(
    panel: PanelCode,
    actor: string,
    wanted: Iterable<string>,
    have: Record<string, BuilderQuestion>,
    fresh: boolean,
  ): Promise<Record<string, BuilderQuestion>> {
    const names = new Set([...wanted].filter(Boolean));
    const questions = { ...have };
    const missing = new Set<string>();
    // Each round reads what is still missing; parents found in one round are read in the next (a chain of three at most).
    for (let round = 0; round < 3; round++) {
      const todo = [...names]
        .filter((n) => !questions[n] && !missing.has(n))
        .slice(0, Math.max(0, MAX_QUESTIONS - Object.keys(questions).length));
      if (!todo.length) break;
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const n = todo[next++]!;
          try {
            const q = fresh
              ? await this.panel.call<Row & { options?: Row[] }>(panel, actor, 'GET', R.question(n))
              : (await this.panel.cachedRead<Row & { options?: Row[] }>(panel, actor, R.question(n))).data;
            const built = this.question(q, q.options ?? []);
            questions[n] = built;
            if (built.parent) names.add(built.parent);
          } catch (e) {
            if (!(e instanceof NotFoundException)) throw e;
            missing.add(n);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(READ_AT_ONCE, todo.length) }, worker));
    }
    return questions;
  }

  private question(q: Row, options: Row[]): BuilderQuestion {
    const all = options
      .slice()
      .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
      .map((o) => ({
        value: str(o.value),
        label: str(o.label ?? o.value),
        parentValue: Array.isArray(o.parentValue) ? o.parentValue.map(str) : [],
        ...(typeof o.isExclusive === 'boolean' ? { isExclusive: o.isExclusive } : {}),
        ...(o.describeLabel ? { describeLabel: str(o.describeLabel) } : {}),
        ...(Array.isArray(o.countries) && o.countries.length ? { countries: o.countries.map(low) } : {}),
      }));
    const base = {
      name: low(q.name),
      label: str(q.label),
      type: low(q.type),
      parent: low(q.parent) || null,
      isRequired: q.isRequired !== false,
      category: Array.isArray(q.category) ? q.category.map(low) : [low(q.category)],
      topic: low(q.topic) || null,
    };
    if (all.length <= MAX_OPTIONS) return { ...base, options: all };
    // A city list (about 129k answers) is not kept whole in the draft or sent to the browser: the first answers, and
    // one for each different parent answer, so the show logic and its checks still read the same.
    const seen = new Set<string>();
    const sample = all.filter((o, i) => {
      const k = JSON.stringify([...o.parentValue].sort());
      const keep = i < SAMPLE_OPTIONS || !seen.has(k);
      seen.add(k);
      return keep;
    });
    return { ...base, options: sample.slice(0, MAX_OPTIONS), optionsTotal: all.length };
  }

  async list(panel: PanelCode) {
    const rows = await this.database.db
      .select()
      .from(questionnaireDrafts)
      .where(and(eq(questionnaireDrafts.dataMode, this.mode(panel)), eq(questionnaireDrafts.panel, panel)))
      .orderBy(desc(questionnaireDrafts.updatedAt))
      .limit(200);
    return rows.map((d) => this.view(d, false));
  }

  async get(panel: PanelCode, id: string) {
    return this.view(await this.row(panel, id), true);
  }

  private async row(panel: PanelCode, id: string): Promise<Draft> {
    const [d] = await this.database.db
      .select()
      .from(questionnaireDrafts)
      .where(and(eq(questionnaireDrafts.id, id), eq(questionnaireDrafts.panel, panel), eq(questionnaireDrafts.dataMode, this.mode(panel))));
    if (!d) throw new NotFoundException('Draft not found');
    return d;
  }

  private view(d: Draft, full: boolean) {
    const base = d.base as BuilderSource;
    const spec = d.spec as DraftSpec;
    const problems = checkDraft(base, spec);
    const writes = planWrites(base, spec);
    return {
      id: d.id,
      dataMode: d.dataMode,
      panel: d.panel,
      category: d.category,
      slug: d.slug,
      name: base.name,
      note: d.note,
      status: d.status,
      createdBy: d.createdBy,
      submittedBy: d.submittedBy,
      submittedAt: d.submittedAt,
      reviewedBy: d.reviewedBy,
      reviewedAt: d.reviewedAt,
      reviewNote: d.reviewNote,
      appliedBy: d.appliedBy,
      appliedAt: d.appliedAt,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      errors: problems.filter((p) => p.level === 'error').length,
      warnings: problems.filter((p) => p.level === 'warning').length,
      changes: writes.length,
      ...(full ? { base, spec, problems, writes: writes.map(({ kind, target, summary }) => ({ kind, target, summary })), applyResult: d.applyResult } : {}),
    };
  }

  async create(panel: PanelCode, actor: string, body: DraftCreate) {
    const base = await this.source(panel, actor, body.category, body.slug);
    try {
      const [d] = await this.database.db
        .insert(questionnaireDrafts)
        .values({
          dataMode: this.mode(panel),
          panel,
          category: body.category,
          slug: body.slug,
          profileId: base.profileId,
          note: body.note ?? null,
          base,
          spec: body.spec ?? specFromSource(base),
          createdBy: actor,
        })
        .returning();
      return this.view(d!, true);
    } catch (e) {
      if (String((e as { code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code) === '23505')
        throw new ConflictException({ code: 'open_draft', message: 'This profile already has an open draft. Finish or discard it first.' });
      throw e;
    }
  }

  async update(panel: PanelCode, id: string, actor: string, body: DraftUpdate) {
    const d = await this.row(panel, id);
    if (d.status !== 'draft') throw new ConflictException({ code: 'not_editable', message: `A draft in ${d.status} can't be edited.` });
    const base = await this.withAdded(panel, actor, d.base as BuilderSource, body.spec);
    const [u] = await this.database.db
      .update(questionnaireDrafts)
      .set({ spec: body.spec, base, ...(body.note !== undefined ? { note: body.note } : {}), updatedAt: new Date() })
      .where(eq(questionnaireDrafts.id, d.id))
      .returning();
    return { before: { spec: d.spec }, view: this.view(u!, true) };
  }

  /**
   * A question added from the bank (or named as a parent) joins the draft's base with its definition as the panel
   * has it now (GET /questions/:name), so the checks, the preview and the apply step see its type and options.
   */
  private async withAdded(panel: PanelCode, actor: string, base: BuilderSource, spec: DraftSpec, fresh = false): Promise<BuilderSource> {
    const names = [...spec.pages.flatMap((p) => p.questions), ...Object.values(spec.rules).map((r) => r.parent ?? '')];
    return { ...base, questions: await this.readQuestions(panel, actor, names, base.questions, fresh) };
  }

  /** draft -> review. Refused while the checks find errors, or when nothing would change. */
  async submit(panel: PanelCode, id: string, actor: string) {
    const d = await this.row(panel, id);
    if (d.status !== 'draft') throw new ConflictException({ code: 'bad_transition', message: `Can't submit a draft in ${d.status}.` });
    const base = d.base as BuilderSource;
    const spec = d.spec as DraftSpec;
    const errors = checkDraft(base, spec).filter((p) => p.level === 'error');
    if (errors.length) throw new BadRequestException({ code: 'draft_errors', message: `Fix ${errors.length} problem(s) first.`, problems: errors });
    if (!planWrites(base, spec).length) throw new BadRequestException({ code: 'no_changes', message: 'The draft changes nothing.' });
    return this.move(d, 'review', { submittedBy: actor, submittedAt: new Date() });
  }

  /** review -> approved | rejected, by someone other than the author and the submitter. */
  async review(panel: PanelCode, id: string, actor: string, body: DraftReview) {
    const d = await this.row(panel, id);
    if (d.status !== 'review') throw new ConflictException({ code: 'bad_transition', message: `Can't review a draft in ${d.status}.` });
    if (d.createdBy === actor || d.submittedBy === actor)
      throw new ForbiddenException({ code: 'four_eyes', message: 'A second admin must review this draft.' });
    return this.move(d, body.decision === 'approve' ? 'approved' : 'rejected', {
      reviewedBy: actor,
      reviewedAt: new Date(),
      reviewNote: body.note ?? null,
    });
  }

  async discard(panel: PanelCode, id: string) {
    const d = await this.row(panel, id);
    if (!['draft', 'review', 'approved'].includes(d.status))
      throw new ConflictException({ code: 'bad_transition', message: `Can't discard a draft in ${d.status}.` });
    return this.move(d, 'discarded', {});
  }

  private async move(d: Draft, status: string, set: Partial<Draft>) {
    const [u] = await this.database.db
      .update(questionnaireDrafts)
      .set({ ...set, status, updatedAt: new Date() })
      .where(and(eq(questionnaireDrafts.id, d.id), inArray(questionnaireDrafts.status, [d.status])))
      .returning();
    if (!u) throw new ConflictException({ code: 'moved_on', message: 'Someone else changed this draft. Reload it.' });
    return { before: { status: d.status }, after: { status }, view: this.view(u, true) };
  }

  /**
   * approved -> applied. Re-reads the profile first and refuses if anything the draft touches changed on the panel
   * since the draft started. Then writes question by question, options, and the pages last, and opens a panel
   * question bank version for review so the change is in the panel's own history too.
   */
  async apply(panel: PanelCode, id: string, actor: string) {
    const d = await this.row(panel, id);
    if (d.status !== 'approved') throw new ConflictException({ code: 'bad_transition', message: `Only an approved draft can be applied (this one is ${d.status}).` });
    const base = d.base as BuilderSource;
    const spec = d.spec as DraftSpec;
    const now = await this.withAdded(panel, actor, await this.source(panel, actor, d.category, d.slug, true), spec, true);
    const writes = planWrites(base, spec);
    const touched = new Set(writes.filter((w) => w.kind !== 'profile_pages').map((w) => w.target));
    const drift: string[] = [];
    if (stable(now.pages) !== stable(base.pages)) drift.push('the profile pages');
    for (const n of touched) if (stable(now.questions[n] ?? null) !== stable(base.questions[n] ?? null)) drift.push(n);
    if (drift.length)
      throw new ConflictException({
        code: 'profile_changed',
        message: `Changed on the panel since this draft started: ${drift.slice(0, 10).join(', ')}. Start a new draft.`,
      });
    const reason = `MADP questionnaire draft ${d.id.slice(0, 8)}`;
    const steps: { kind: string; target: string; ok: boolean; error?: string }[] = [];
    for (const w of writes) {
      try {
        if (w.kind === 'question') await this.panel.call(panel, actor, 'PUT', R.question(w.target), undefined, w.body);
        else if (w.kind === 'options') await this.panel.call(panel, actor, 'PUT', R.questionOptions(w.target), undefined, w.body);
        else await this.panel.call(panel, actor, 'PUT', R.profile(d.profileId), undefined, w.body);
        steps.push({ kind: w.kind, target: w.target, ok: true });
      } catch (e) {
        steps.push({ kind: w.kind, target: w.target, ok: false, error: (e as Error).message.slice(0, 300) });
        break;
      }
    }
    const failed = steps.find((s) => !s.ok);
    let version: { number: number } | null = null;
    let versionError: string | null = null;
    if (!failed)
      try {
        version = await this.panel.call<{ number: number }>(panel, actor, 'POST', R.qbVersions, undefined, { note: reason });
        await this.panel.call(panel, actor, 'POST', R.qbVersionAction(version.number, 'review'));
      } catch (e) {
        versionError = (e as Error).message.slice(0, 300);
      }
    const applyResult = { steps, panelVersion: version?.number ?? null, versionError, at: new Date().toISOString() };
    const [u] = await this.database.db
      .update(questionnaireDrafts)
      .set({
        applyResult,
        updatedAt: new Date(),
        ...(failed ? {} : { status: 'applied', appliedBy: actor, appliedAt: new Date() }),
      })
      .where(eq(questionnaireDrafts.id, d.id))
      .returning();
    return { ok: !failed, applyResult, view: this.view(u!, true) };
  }
}

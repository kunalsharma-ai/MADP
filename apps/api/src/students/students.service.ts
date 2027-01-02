import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import {
  STUDENT_OTHER,
  STUDENT_QUESTIONS,
  STUDENT_STATES,
  type DataMode,
  type DeviceKind,
  type PanelCode,
  type StudentCount,
  type StudentListQuery,
  type StudentPanelSetup,
  type StudentPanelState,
  type StudentQuestionUpdate,
  type StudentRow,
  type StudentState,
  type StudentSwitch,
  type StudentTyped,
  type StudentTypedDecision,
  type StudentTypedResult,
  type StudentTypedView,
  type StudentsQuery,
  type StudentsSummary,
  type StudentsView,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { ageFrom } from '../engagement/gate.js';
import { surveysOf } from '../family/family.service.js';
import { Mongo } from '../mongo/mongo.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { memberKey, studentMembers, type StudentMember } from './student-members.js';

type Actor = { id: string; ip: string | null };
const CAPABILITY = 'admin.students' as const;
const DAY = 86_400_000;
/** Asked of every student, whatever they study. With all of these answered the study part is complete. */
const ALWAYS = [
  'student-level',
  'student-study-mode',
  'student-finish-year',
  'student-living',
  'student-devices',
  'student-fees-paid-by',
  'student-after-studies',
  'student-career-field',
  'student-career-industry',
  'student-career-department',
  'student-career-job',
  'student-higher-studies',
  'student-internship',
];
const names = STUDENT_QUESTIONS.map((q) => q.name);
/** What the list shows, with the typed text where a member chose Other. */
const SHOWN = [
  'student-level',
  'student-school',
  'student-university',
  'student-exam',
  'student-degree',
  'student-field',
  'student-branch',
  'student-finish-year',
  'student-career-field',
  'student-career-industry',
  'student-career-job',
];

interface Answers {
  values: Map<string, string[]>;
  answered: number;
  at: Date | null;
}
interface Row extends Record<string, unknown> {
  m: string;
  first_name_enc: string | null;
  last_name_enc: string | null;
  email_enc: string | null;
  dob: string | null;
  country: string | null;
  device_kind: string | null;
  device_os: string | null;
  sent: number;
  opened: number;
  completed: number;
  last_sent: string | Date | null;
}

const messageOf = (e: unknown) => {
  const r = e instanceof HttpException ? e.getResponse() : null;
  const m =
    r && typeof r === 'object' && 'message' in r ? String(r.message) : e instanceof Error ? e.message : '';
  return m.slice(0, 300) || 'The panel did not answer';
};
const tally = (xs: (string | null)[]): StudentCount[] => {
  const n = new Map<string, number>();
  for (const x of xs) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n]
    .map(([value, count]) => ({ value, n: count }))
    .sort((a, b) => b.n - a.n || a.value.localeCompare(b.value));
};

/**
 * Students (Kunal, 2 Jan 2027): who they are and what they study, and the student questions of the panels. The panels
 * keep the questions, the switch and the lists; MADP reads and changes them there and keeps no copy.
 */
@Injectable()
export class StudentsService {
  constructor(
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
    private readonly registry: ConnectorRegistry,
    private readonly panel: PanelAdminService,
  ) {}

  dataMode(): DataMode {
    return this.registry.all().some((s) => s.dataMode === 'live') ? 'live' : 'demo';
  }

  /** Each panel in its own mode, never DEMO and live together in one answer. */
  private async members(panels: PanelCode[]): Promise<StudentMember[]> {
    const mode = this.dataMode();
    return studentMembers(
      this.database,
      this.mongo,
      mode,
      panels.filter((p) => this.registry.get(p).dataMode === mode),
    );
  }

  private async answersOf(students: StudentMember[]): Promise<Map<string, Answers>> {
    const out = new Map<string, Answers>();
    if (!students.length) return out;
    const mine = new Set(students.map(memberKey));
    const cursor = this.mongo.profileAnswers.find(
      {
        dataMode: this.dataMode(),
        panel: { $in: [...new Set(students.map((s) => s.panel))] },
        sourceQuestionId: { $in: [...names, ...SHOWN.map((n) => `${n}_specify`)] },
        'values.0': { $exists: true },
      },
      {
        projection: {
          _id: 0,
          panel: 1,
          sourceMemberId: 1,
          sourceQuestionId: 1,
          values: 1,
          sourceUpdatedAt: 1,
        },
      },
    );
    for await (const a of cursor) {
      const k = memberKey(a);
      if (!mine.has(k)) continue;
      const x = out.get(k) ?? { values: new Map<string, string[]>(), answered: 0, at: null };
      out.set(k, x);
      x.values.set(a.sourceQuestionId, a.values);
      if (a.sourceQuestionId.endsWith('_specify')) continue;
      x.answered++;
      if (a.sourceUpdatedAt && (!x.at || a.sourceUpdatedAt > x.at)) x.at = a.sourceUpdatedAt;
    }
    return out;
  }

  /** Complete: every question asked of all students is answered, leaving out those switched off on that panel. */
  private stateOf(a: Answers | undefined, asked: Set<string>): StudentState {
    if (!a?.answered) return 'none';
    return ALWAYS.every((q) => a.values.has(q) || !asked.has(q)) ? 'done' : 'started';
  }

  private async all(panels: PanelCode[]) {
    const students = await this.members(panels);
    const answers = await this.answersOf(students);
    // A question nobody of a panel answered is switched off there (or brand new), so it can't be missing.
    const asked = new Map<PanelCode, Set<string>>();
    for (const s of students) {
      const set = asked.get(s.panel) ?? new Set<string>();
      asked.set(s.panel, set);
      for (const q of answers.get(memberKey(s))?.values.keys() ?? []) set.add(q);
    }
    return students.map((s) => {
      const a = answers.get(memberKey(s));
      const say = (q: string) => {
        const v = a?.values.get(q)?.[0];
        if (!v) return null;
        return v === STUDENT_OTHER ? (a?.values.get(`${q}_specify`)?.[0] ?? 'Other') : v;
      };
      return { s, a, say, state: this.stateOf(a, asked.get(s.panel)!) };
    });
  }

  async list(panels: PanelCode[], q: StudentsQuery, admin: Actor & { pii: boolean }): Promise<StudentsView> {
    const all = await this.all(panels);
    const known = new Map(
      all.length
        ? (
            await this.database.db.execute<Row>(sql`
              select pm.id as m, si.first_name_enc, si.last_name_enc, si.email_enc, si.date_of_birth_enc as dob, si.country,
                si.device_kind, si.device_os, sv.sent, sv.opened, sv.completed, sv.last_sent
              from panel_membership pm join source_identity si on si.id = pm.source_identity_id
              ${surveysOf('adults', 'students')}
              where pm.id = any(${`{${all.map((x) => x.s.membershipId).join(',')}}`}::uuid[])`)
          ).rows.map((r) => [r.m, r])
        : [],
    );
    const rows = all.map((x) => ({ ...x, r: known.get(x.s.membershipId)! })).filter((x) => x.r);
    const countries = new Set((q.country ?? '').toLowerCase().split(',').filter(Boolean));
    const land = (x: (typeof rows)[number]) => x.r.country?.toLowerCase() ?? null;
    const hits = rows
      .filter(
        (x) =>
          (!q.panel || x.s.panel === q.panel) &&
          (!countries.size || countries.has(land(x) ?? 'none')) &&
          (!q.level || x.say('student-level') === q.level) &&
          (!q.field || x.say('student-field') === q.field) &&
          (!q.career || x.say('student-career-field') === q.career) &&
          (!q.state || x.state === q.state),
      )
      .sort(
        (a, b) =>
          (b.s.since?.getTime() ?? 0) - (a.s.since?.getTime() ?? 0) ||
          a.s.membershipId.localeCompare(b.s.membershipId),
      );
    const page = Math.min(q.page, Math.max(1, Math.ceil(hits.length / q.size)));
    const now = new Date();
    const items = hits
      .slice((page - 1) * q.size, page * q.size)
      .map(({ s, a, say, state, r }): StudentRow => {
        const name = admin.pii
          ? [this.crypto.decrypt(r.first_name_enc), this.crypto.decrypt(r.last_name_enc)]
              .filter(Boolean)
              .join(' ')
          : '';
        return {
          membershipId: s.membershipId,
          personId: s.personId,
          panel: s.panel,
          name: name || null,
          email: admin.pii ? this.crypto.decrypt(r.email_enc) : null,
          country: r.country,
          age: ageFrom(this.crypto.decrypt(r.dob), now),
          device: r.device_kind as DeviceKind | null,
          os: r.device_os,
          level: say('student-level'),
          place: say('student-school') ?? say('student-university') ?? say('student-exam'),
          degree: say('student-degree'),
          field: say('student-field'),
          branch: say('student-branch'),
          finishYear: say('student-finish-year'),
          careerField: say('student-career-field'),
          careerIndustry: say('student-career-industry'),
          careerJob: say('student-career-job'),
          state,
          answered: a?.answered ?? 0,
          answeredAt: a?.at?.toISOString() ?? null,
          sent: r.sent,
          opened: r.opened,
          completed: r.completed,
          lastSentAt: r.last_sent ? new Date(r.last_sent).toISOString() : null,
        };
      });
    await this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action: 'students.viewed',
      targetType: 'panel',
      targetId: panels.join(','),
      metadata: { pii: admin.pii, rows: items.length, total: hits.length },
      ip: admin.ip,
    });
    const sum = (k: 'sent' | 'completed') => rows.reduce((n, x) => n + x.r[k], 0);
    return {
      dataMode: this.dataMode(),
      namesShown: admin.pii,
      students: rows.length,
      states: Object.fromEntries(
        STUDENT_STATES.map((st) => [st, rows.filter((x) => x.state === st).length]),
      ) as Record<StudentState, number>,
      sent: sum('sent'),
      completed: sum('completed'),
      facets: {
        panels: tally(rows.map((x) => x.s.panel)),
        countries: tally(rows.map((x) => land(x) ?? 'none')),
        levels: tally(rows.map((x) => x.say('student-level'))),
        fields: tally(rows.map((x) => x.say('student-field'))),
        careers: tally(rows.map((x) => x.say('student-career-field'))),
      },
      total: hits.length,
      page,
      size: q.size,
      items,
    };
  }

  /** The same students, counted only. */
  async summary(panels: PanelCode[]): Promise<StudentsSummary> {
    const all = await this.all(panels);
    const days = all.map((x) =>
      x.s.since ? Math.floor((Date.now() - x.s.since.getTime()) / DAY) : Infinity,
    );
    return {
      dataMode: this.dataMode(),
      students: all.length,
      done: all.filter((x) => x.state === 'done').length,
      byPanel: panels
        .map((panel) => ({ panel, students: all.filter((x) => x.s.panel === panel).length }))
        .filter((x) => x.students > 0),
      byLevel: tally(all.map((x) => x.say('student-level'))),
      weekly: Array.from({ length: 12 }, (_, i) => days.filter((d) => Math.floor(d / 7) === 11 - i).length),
      last30Days: days.filter((d) => d < 30).length,
    };
  }

  // --- the questions, on the panels -----------------------------------------------------------------------------

  private missing(panel: PanelCode): StudentPanelState | null {
    if (!this.panel.configured(panel))
      return { panel, state: 'not_connected', message: 'Connect this panel on Panel connections first.' };
    if (!this.panel.offers(panel, CAPABILITY))
      return {
        panel,
        state: 'update_needed',
        message:
          'This panel needs its new build. After the update, press Check contract on Panel connections.',
      };
    return null;
  }

  setup(panels: PanelCode[], actor: string): Promise<StudentPanelState[]> {
    return Promise.all(
      panels.map(async (panel): Promise<StudentPanelState> => {
        const no = this.missing(panel);
        if (no) return no;
        try {
          return {
            panel,
            state: 'ready',
            ...(await this.panel.call<StudentPanelSetup>(panel, actor, 'GET', R.students)),
          };
        } catch (e) {
          return { panel, state: 'error', message: messageOf(e) };
        }
      }),
    );
  }

  /** Changes several panels, one after the other; each says for itself whether it worked. */
  private async onEach(panels: PanelCode[], change: (panel: PanelCode) => Promise<void>) {
    const out: { panel: PanelCode; ok: boolean; message: string | null }[] = [];
    for (const panel of [...new Set(panels)]) {
      const no = this.missing(panel);
      if (no) {
        out.push({ panel, ok: false, message: 'message' in no ? no.message : null });
        continue;
      }
      try {
        await change(panel);
        out.push({ panel, ok: true, message: null });
      } catch (e) {
        out.push({ panel, ok: false, message: messageOf(e) });
      }
    }
    return out;
  }

  private log(admin: Actor, panel: PanelCode, action: string, targetId: string, x: object) {
    return this.audit.record({
      actorId: admin.id,
      actorType: 'admin',
      action,
      targetType: 'student_questions',
      targetId,
      panel,
      ip: admin.ip,
      ...x,
    });
  }

  flip(body: StudentSwitch, admin: Actor) {
    return this.onEach(body.panels, async (panel) => {
      const before = await this.panel.call<StudentPanelSetup>(panel, admin.id, 'GET', R.students);
      const after = await this.panel.call<StudentPanelSetup>(panel, admin.id, 'PUT', R.students, undefined, {
        enabled: body.enabled,
      });
      await this.log(admin, panel, body.enabled ? 'students.switched_on' : 'students.switched_off', panel, {
        reason: body.reason,
        before: { enabled: before.enabled },
        after: { enabled: after.enabled },
      });
    });
  }

  change(body: StudentQuestionUpdate, admin: Actor) {
    return this.onEach(body.panels, async (panel) => {
      const now = await this.panel.call<StudentPanelSetup>(panel, admin.id, 'GET', R.students);
      const was = now.questions.find((q) => q.name === body.question);
      if (!was) throw new BadRequestException('This panel does not have this question');
      const off = new Set(now.questions.filter((q) => !q.on).map((q) => q.name));
      if (body.on === true) off.delete(body.question);
      if (body.on === false) off.add(body.question);
      const labels = Object.fromEntries(
        now.questions.filter((q) => q.label !== q.defaultLabel).map((q) => [q.name, q.label]),
      );
      if (body.label) labels[body.question] = body.label;
      else if (body.label === '') delete labels[body.question];
      const after = await this.panel.call<StudentPanelSetup>(panel, admin.id, 'PUT', R.students, undefined, {
        ...(body.on === undefined ? {} : { off: [...off] }),
        ...(body.label === undefined ? {} : { labels }),
      });
      const is = after.questions.find((q) => q.name === body.question);
      await this.log(admin, panel, 'students.question_changed', body.question, {
        reason: body.reason,
        before: { on: was.on, label: was.label },
        after: { on: is?.on, label: is?.label },
      });
    });
  }

  /** What members typed under Other on these panels, most members first. Texts and counts only. */
  async typed(panels: PanelCode[], actor: string): Promise<Omit<StudentTypedView, 'canDecide'>> {
    const all = await Promise.all(
      panels.map(async (panel) => {
        const no = this.missing(panel);
        if (no)
          return { panel, ok: false, message: 'message' in no ? no.message : null, total: 0, items: [] };
        try {
          const r = await this.panel.call<{ total: number; items: Omit<StudentTyped, 'panel'>[] }>(
            panel,
            actor,
            'GET',
            R.studentsTyped,
          );
          return {
            panel,
            ok: true,
            message: null,
            total: r.total,
            items: r.items.map((i) => ({ ...i, panel })),
          };
        } catch (e) {
          return { panel, ok: false, message: messageOf(e), total: 0, items: [] };
        }
      }),
    );
    return {
      panels: all.map(({ panel, ok, message, total }) => ({ panel, ok, message, total })),
      items: all
        .flatMap((x) => x.items)
        .sort((a, b) => b.members - a.members || a.text.localeCompare(b.text)),
    };
  }

  options(q: StudentListQuery, actor: string) {
    return this.panel.call<{ total: number; items: string[] }>(q.panel, actor, 'GET', R.studentsList, {
      question: q.question,
      scope: q.scope,
      q: q.q,
    });
  }

  async decide(body: StudentTypedDecision, others: PanelCode[], admin: Actor): Promise<StudentTypedResult> {
    const { panel, everywhere, ...rest } = body;
    const r = await this.panel.call<{ members: number; answer: string | null }>(
      panel,
      admin.id,
      'POST',
      R.studentsTyped,
      undefined,
      rest,
    );
    const metadata = {
      scope: body.scope,
      text: body.text,
      to: body.to ?? body.label ?? null,
      members: r.members,
    };
    await this.log(admin, panel, `students.typed_${body.action}`, body.question, { metadata });
    const also =
      everywhere && body.action === 'add'
        ? await this.onEach(others, async (p) => {
            try {
              await this.panel.call(p, admin.id, 'POST', R.studentsTyped, undefined, rest);
            } catch (e) {
              // Already in that panel's list: nothing to do there.
              if (e instanceof HttpException && e.getStatus() === 409) return;
              throw e;
            }
            await this.log(admin, p, 'students.typed_add', body.question, {
              metadata: { ...metadata, from: panel },
            });
          })
        : [];
    return { ...r, also };
  }
}

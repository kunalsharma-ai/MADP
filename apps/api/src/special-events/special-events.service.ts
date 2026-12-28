import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type {
  ConsoleEvents,
  PanelCode,
  SpecialEventCalendar,
  SpecialEventCreate,
  SpecialEventPlace,
  SpecialEventRow,
  SpecialEventRun,
  SpecialEventSave,
  SpecialEventSettingsSave,
  SpecialEventsView,
} from '@madp/contracts';
import {
  CATALOG,
  addDays,
  designTheme,
  occurrencesOf,
  type EventDef,
  type Occurrence,
} from '@madp/event-themes';
import { API_ENV } from '../common/tokens.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { Database } from '../db/database.js';
import { specialEventDates, specialEventRuns, specialEvents, specialEventSettings } from '../db/schema.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import {
  HOLIDAY_CALENDARS,
  calendarUrl,
  compare,
  parseIcs,
  type HolidayCalendar,
} from './holiday-calendar.js';

const TICK_MS = 5 * 60_000;
const LOCK_KEY = 4_206_742_318;
const DAY_MS = 86_400_000;
/** How far ahead the panels hold the calendar, so they stay right for months if MADP is away. */
const AHEAD_DAYS = 150;
/** A failed calendar or panel is tried again after this. */
const RETRY_MS = 30 * 60_000;
const FETCH_MS = 15_000;
const MAX_BYTES = 3_000_000;
const SYSTEM = 'special-events';
/** Above every normal score (see packages/event-themes/src/pick.ts), so an override always wins. */
const FORCED = 10_000;

type Settings = SpecialEventsView['settings'];
const DEFAULTS: Settings = {
  places: {},
  country: 'IN',
  forceEventId: null,
  pause: false,
  overrideUntil: null,
};

const words = (e: unknown) => {
  const r = (e as { response?: { message?: unknown } }).response?.message;
  return String(typeof r === 'string' ? r : ((e as Error).message ?? e)).slice(0, 300);
};

/**
 * The central calendar of special events. Every 5 minutes one API instance looks whether something is due: once a day
 * it reads the public holiday calendars, and whenever the schedule changed (at least daily, because it moves with the
 * date) it sends it to each panel. The dashboards then turn themes on and off by themselves on the member's own day.
 */
@Injectable()
export class SpecialEvents implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('SpecialEvents');
  private timer: NodeJS.Timeout | null = null;
  /** Replaced in tests. */
  fetchText = async (url: string): Promise<string> => {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS), redirect: 'error' }).catch(() => {
      throw new Error('The calendar site could not be reached');
    });
    if (!res.ok) throw new Error(`The calendar answered ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error('The calendar file is too large');
    return text;
  };
  /** Replaced in tests: the date everything is worked out for. */
  now = () => new Date();

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
    private readonly panel: PanelAdminService,
  ) {}

  private get db() {
    return this.database.db;
  }
  private today() {
    return this.now().toISOString().slice(0, 10);
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    const run = () => void this.tick().catch((e) => this.log.warn(String(e)));
    this.timer = setInterval(run, TICK_MS);
    this.timer.unref?.();
    setTimeout(run, 20_000).unref?.();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One automatic round. Only one API instance works at a time. */
  async tick(force = false) {
    const client = await this.database.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [LOCK_KEY]);
      if (!got.rows[0]?.ok) return false;
      try {
        const runs = new Map((await this.runs()).map((r) => [r.job, r]));
        const now = this.now().getTime();
        const due = (job: string, every: number) => {
          const r = runs.get(job);
          return force || !r || now - Date.parse(r.at) >= (r.ok ? every : RETRY_MS);
        };
        await Promise.all(
          HOLIDAY_CALENDARS.filter((c) => due(`calendar:${c.key}`, DAY_MS)).map((c) => this.readCalendar(c)),
        );
        await this.push(force);
        return true;
      } finally {
        await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
      }
    } finally {
      client.release();
    }
  }

  private async record(job: string, ok: boolean, message: string, version?: string, detail?: unknown) {
    const at = this.now();
    await this.db
      .insert(specialEventRuns)
      .values({ job, ok, message, version, detail, at, okAt: ok ? at : null })
      .onConflictDoUpdate({
        target: specialEventRuns.job,
        set: {
          ok,
          message,
          at,
          ...(ok ? { okAt: at, version: version ?? null, detail: detail ?? null } : {}),
        },
      });
  }

  private async readCalendar(c: HolidayCalendar) {
    try {
      const holidays = parseIcs(await this.fetchText(calendarUrl(c)));
      const { fixes, agree, odd } = compare(c, holidays);
      if (!holidays.length) throw new Error('The calendar is empty');
      await this.db.transaction(async (tx) => {
        for (const f of fixes)
          await tx
            .insert(specialEventDates)
            .values({ ...f, source: 'calendar' })
            .onConflictDoUpdate({
              target: [specialEventDates.eventId, specialEventDates.key, specialEventDates.source],
              set: { day: f.day, note: f.note, updatedAt: this.now() },
            });
      });
      const moved = fixes.length - agree;
      await this.record(
        `calendar:${c.key}`,
        true,
        `${fixes.length ? `${fixes.length} dates checked, ${moved ? `${moved} corrected` : 'all as computed'}` : 'No movable dates in it'}${odd.length ? `, ${odd.length} to look at` : ''}`,
        undefined,
        { odd },
      );
    } catch (e) {
      // The computed dates stay in use; the screen shows the failure.
      await this.record(`calendar:${c.key}`, false, words(e));
    }
  }

  private async runs(): Promise<(SpecialEventRun & { version: string | null; detail: unknown })[]> {
    const rows = await this.db.select().from(specialEventRuns);
    return rows.map((r) => ({ ...r, at: r.at.toISOString(), okAt: r.okAt?.toISOString() ?? null }));
  }

  private async settings(): Promise<Settings> {
    const [row] = await this.db.select().from(specialEventSettings).where(eq(specialEventSettings.id, 1));
    if (!row) return DEFAULTS;
    const { places, country, forceEventId, pause, overrideUntil } = row;
    // An override that ran out is over by itself.
    const live = !!overrideUntil && overrideUntil >= this.today();
    return {
      places: places as Record<string, boolean>,
      country,
      forceEventId: live ? forceEventId : null,
      pause: live && pause,
      overrideUntil: live ? overrideUntil : null,
    };
  }

  /** Every event with what admins and the calendar sync changed. */
  private async load() {
    const [rows, dates, settings] = await Promise.all([
      this.db.select().from(specialEvents),
      this.db.select().from(specialEventDates),
      this.settings(),
    ]);
    const changed = new Map(rows.map((r) => [r.id, r]));
    const defs: EventDef[] = [...CATALOG, ...rows.filter((r) => r.own).map((r) => r.own as EventDef)];
    const fixed = new Map<string, Record<string, string>>();
    const from = new Map<string, 'calendar' | 'admin'>();
    // The admin's date is written last, so it wins over the calendar's.
    for (const d of dates.sort((a) => (a.source === 'admin' ? 1 : -1))) {
      fixed.set(d.eventId, { ...fixed.get(d.eventId), [d.key]: d.day });
      from.set(`${d.eventId}|${d.key}`, d.source as 'calendar' | 'admin');
    }
    return { settings, defs, fixed, from, changed };
  }

  private schedule(
    l: Awaited<ReturnType<SpecialEvents['load']>>,
    from: string,
    to: string,
    withForced = true,
  ): Occurrence[] {
    const { settings, defs, fixed, changed } = l;
    if (withForced && settings.pause) {
      from = addDays(settings.overrideUntil!, 1);
      if (from > to) return [];
    }
    const out = defs
      .filter((e) => changed.get(e.id)?.enabled !== false)
      .flatMap((e) => occurrencesOf(e, from, to, fixed.get(e.id), changed.get(e.id)?.boost ?? 0));
    // A pause also hides the first days of a theme that starts inside it.
    if (withForced && settings.pause) for (const o of out) if (o.from < from) o.from = from;
    const forced =
      withForced && settings.forceEventId ? defs.find((e) => e.id === settings.forceEventId) : undefined;
    if (!forced) return out;
    const today = this.today();
    const until = settings.overrideUntil!;
    const { id, name, category, level, tone, greeting, message, theme } = forced;
    return [
      {
        id,
        name,
        category,
        level,
        tone,
        start: today,
        end: until,
        from: today,
        to: until,
        countries: [],
        audiences: [],
        cultural: false,
        boost: FORCED,
        greeting,
        message,
        theme,
      },
      ...out,
    ];
  }

  /** What a panel gets. The version is a hash, so the same schedule is never sent twice. */
  private async payload(place: string, l?: Awaited<ReturnType<SpecialEvents['load']>>) {
    l ??= await this.load();
    const on = l.settings.places[place] !== false;
    // Yesterday is included: it is still yesterday for members west of Greenwich.
    const from = addDays(this.today(), -1);
    const to = addDays(from, AHEAD_DAYS);
    const events = on
      ? this.schedule(l, from, to).filter((o) => !(o.audiences.length === 1 && o.audiences[0] === 'admin'))
      : [];
    const version = createHash('sha256')
      .update(JSON.stringify({ on, from, events }))
      .digest('hex')
      .slice(0, 16);
    return { on, version, from, to, events };
  }

  private panels() {
    return this.registry.all().map((s) => s.panel as PanelCode);
  }

  /** Sends the schedule to every panel that takes it and does not hold it yet. */
  async push(force = false) {
    const runs = new Map((await this.runs()).map((r) => [r.job, r]));
    const l = await this.load();
    await Promise.all(
      this.panels().map(async (p) => {
        if (!this.panel.offers(p, 'admin.event_themes')) return;
        const body = await this.payload(p, l);
        const last = runs.get(`panel:${p}`);
        if (!force && last) {
          if (last.ok && last.version === body.version) return;
          if (!last.ok && this.now().getTime() - Date.parse(last.at) < RETRY_MS) return;
        }
        try {
          const r = await this.panel.call<{ version?: string }>(
            p,
            SYSTEM,
            'PUT',
            R.eventThemes,
            undefined,
            body,
            { timeoutMs: 30_000 },
          );
          if (r.version !== body.version) throw new Error('The panel did not keep the calendar it was sent');
          await this.record(
            `panel:${p}`,
            true,
            body.on ? `${body.events.length} events up to ${body.to}` : 'Themes switched off',
            body.version,
          );
        } catch (e) {
          await this.record(`panel:${p}`, false, words(e));
        }
      }),
    );
  }

  async view(canEdit: boolean): Promise<SpecialEventsView> {
    const [l, runs] = await Promise.all([this.load(), this.runs()]);
    const today = this.today();
    const cc = l.settings.country;
    const events = l.defs.map((e): SpecialEventRow => {
      const mine = l.fixed.get(e.id);
      const all = occurrencesOf(e, addDays(today, -400), addDays(today, 800), mine);
      // A feast can fall a day later in some countries: the console's own country is shown when it keeps the day.
      const here = all.filter(
        (o) => !o.except?.includes(cc) && (!o.countries.length || o.countries.includes(cc)),
      );
      const shown = here.length ? here : all;
      const next = shown.find((o) => o.to >= today) ?? null;
      const last = shown.filter((o) => o.to < today).at(-1) ?? null;
      const change = l.changed.get(e.id);
      const key = next ? this.keyOf(e, next, mine) : '';
      const {
        id,
        name,
        category,
        level,
        tone,
        countries,
        audiences,
        cultural,
        movable,
        greeting,
        message,
        source,
        theme,
        lead,
      } = e;
      return {
        id,
        name,
        category,
        level,
        tone,
        countries,
        audiences,
        cultural,
        movable,
        greeting,
        message,
        source,
        theme,
        lead,
        own: !!change?.own,
        enabled: change?.enabled ?? true,
        boost: change?.boost ?? 0,
        next: next && {
          key,
          start: next.start,
          end: next.end,
          from: next.from,
          to: next.to,
          dateFrom: l.from.get(`${e.id}|${key}`) ?? 'rule',
        },
        last: last && { start: last.start, end: last.end },
        status: !next ? 'past' : next.from <= today ? 'active' : 'upcoming',
      };
    });
    const run = (job: string) => {
      const r = runs.find((x) => x.job === job);
      return r ? { job: r.job, ok: r.ok, message: r.message, at: r.at, okAt: r.okAt } : null;
    };
    const places: SpecialEventPlace[] = [
      {
        place: 'console',
        name: 'MADP console',
        on: l.settings.places.console !== false,
        ready: true,
        run: null,
        upToDate: true,
      },
    ];
    for (const p of this.panels()) {
      const r = runs.find((x) => x.job === `panel:${p}`);
      const ready = this.panel.offers(p, 'admin.event_themes');
      places.push({
        place: p,
        name: p.toUpperCase(),
        on: l.settings.places[p] !== false,
        ready,
        run: run(`panel:${p}`),
        upToDate: ready && !!r?.ok && r.version === (await this.payload(p, l)).version,
      });
    }
    const alerts: string[] = [];
    for (const p of places) {
      if (!p.ready)
        alerts.push(
          `${p.name} can't show event themes yet: its panel needs the new version. After the update press Check contract on Panel connections.`,
        );
      else if (p.run && !p.run.ok)
        alerts.push(
          `${p.name} did not take the last calendar: ${p.run.message.replace(/\.$/, '')}. It keeps the one it has, and MADP tries again every 30 minutes.`,
        );
    }
    const calendars = HOLIDAY_CALENDARS.map((c) => ({
      name: c.name,
      ...(run(`calendar:${c.key}`) ?? {
        job: `calendar:${c.key}`,
        ok: false,
        message: 'Not read yet',
        at: '',
        okAt: null,
      }),
    }));
    const failed = calendars.filter((c) => c.at && !c.ok);
    if (failed.length)
      alerts.push(
        `${failed.map((c) => c.name).join(', ')} could not be read. The computed dates are used meanwhile, so nothing stops.`,
      );
    for (const r of runs)
      for (const o of (r.detail as { odd?: string[] } | null)?.odd ?? [])
        alerts.push(`Please check a date. ${o}.`);
    return { today, settings: l.settings, events, places, calendars, alerts, canEdit };
  }

  /** The year key an appearance is corrected under: `2027`, or `2027/2` when the day comes twice that year. */
  private keyOf(e: EventDef, o: Occurrence, fixed?: Record<string, string>) {
    const y = o.start.slice(0, 4);
    const twice = occurrencesOf(e, `${y}-01-01`, `${y}-12-31`, fixed).filter(
      (x) => x.start.startsWith(y) && x.countries.join() === o.countries.join(),
    );
    const by = Object.entries(e.shift ?? {}).find(([c]) => o.countries.includes(c))?.[1] ?? 0;
    const at = twice.findIndex((x) => x.start === o.start);
    return `${y}${at > 0 ? '/2' : ''}${by ? `+${by}` : ''}`;
  }

  async calendar(from: string, to: string): Promise<SpecialEventCalendar> {
    return { from, to, events: this.schedule(await this.load(), from, to) };
  }

  async forConsole(): Promise<ConsoleEvents> {
    const l = await this.load();
    const from = addDays(this.today(), -1);
    return {
      on: l.settings.places.console !== false,
      country: l.settings.country,
      events: this.schedule(l, from, addDays(from, 4)).filter(
        (o) => !o.countries.length || o.countries.includes(l.settings.country),
      ),
    };
  }

  async saveSettings(s: SpecialEventSettingsSave, by: string) {
    const before = await this.settings();
    if (s.forceEventId && !(await this.load()).defs.some((e) => e.id === s.forceEventId))
      throw new BadRequestException({ message: 'That event does not exist' });
    const over = !!(s.forceEventId || s.pause);
    if (over && (s.overrideUntil! < this.today() || s.overrideUntil! > addDays(this.today(), 60)))
      throw new BadRequestException({ message: 'The override can last from today up to 60 days' });
    const row = {
      places: s.places,
      country: s.country,
      forceEventId: s.pause ? null : s.forceEventId,
      pause: s.pause,
      overrideUntil: over ? s.overrideUntil : null,
      updatedBy: by,
      updatedAt: this.now(),
    };
    await this.db
      .insert(specialEventSettings)
      .values({ id: 1, ...row })
      .onConflictDoUpdate({ target: specialEventSettings.id, set: row });
    return { before, after: await this.settings() };
  }

  async save(id: string, s: SpecialEventSave, by: string) {
    const l = await this.load();
    const e = l.defs.find((x) => x.id === id);
    if (!e) throw new NotFoundException({ message: 'That event does not exist' });
    const was = l.changed.get(id);
    const before = {
      enabled: was?.enabled ?? true,
      boost: was?.boost ?? 0,
      ...(s.date ? { date: l.fixed.get(id)?.[s.date.key] ?? null } : {}),
    };
    const set = { enabled: s.enabled, boost: s.boost, updatedBy: by, updatedAt: this.now() };
    await this.db
      .insert(specialEvents)
      .values({ id, ...set })
      .onConflictDoUpdate({ target: specialEvents.id, set });
    if (s.date) {
      const { key, day } = s.date;
      if (day && Math.abs(Number(day.slice(0, 4)) - Number(key.slice(0, 4))) > 1)
        throw new BadRequestException({ message: 'The new date is in another year' });
      await this.db
        .delete(specialEventDates)
        .where(
          and(
            eq(specialEventDates.eventId, id),
            eq(specialEventDates.key, key),
            eq(specialEventDates.source, 'admin'),
          ),
        );
      if (day)
        await this.db
          .insert(specialEventDates)
          .values({ eventId: id, key, day, source: 'admin', note: s.reason, updatedBy: by });
    }
    return { before, after: { enabled: s.enabled, boost: s.boost, ...(s.date ? { date: s.date.day } : {}) } };
  }

  async create(s: SpecialEventCreate, by: string): Promise<EventDef> {
    const slug =
      s.name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 44) || 'event';
    const taken = new Set((await this.load()).defs.map((e) => e.id));
    let id = `own-${slug}`;
    for (let i = 2; taken.has(id); i++) id = `own-${slug}-${i}`;
    const { reason: _, colour, countries, audiences, rule, ...rest } = s;
    const def: EventDef = {
      ...rest,
      id,
      rule,
      // Major events start a week early, as the built-in ones do.
      lead: s.level === 1 ? 7 : 0,
      countries,
      audiences,
      movable: false,
      source: 'Added in MADP',
      match: [],
      theme: designTheme(id, s.name, s.category, s.tone, colour),
    };
    if (s.tone === 'solemn' && /happy|merry|congrat/i.test(`${s.greeting} ${s.message}`))
      throw new BadRequestException({ message: 'A solemn day should not say happy or merry' });
    await this.db.insert(specialEvents).values({ id, own: def, updatedBy: by });
    return def;
  }

  async remove(id: string) {
    const gone = await this.db
      .delete(specialEvents)
      .where(and(eq(specialEvents.id, id), sql`${specialEvents.own} is not null`))
      .returning();
    if (!gone.length)
      throw new NotFoundException({
        message: 'Only events added in MADP can be removed. Switch a built-in one off instead.',
      });
    await this.db.delete(specialEventDates).where(eq(specialEventDates.eventId, id));
    return gone[0]!.own as EventDef;
  }
}

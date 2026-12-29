'use client';

import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import type { SpecialEventRow, SpecialEventsView } from '@madp/contracts';
import { addDays, type Occurrence } from '@madp/event-themes';
import { appliesTo } from '@madp/event-themes/pick';
import { eventSettingsAction, eventSyncAction } from '@/app/special-event-actions';
import { BrandLogo } from '@/components/brand-logo';
import { countryName } from '@/components/country';
import { useEventTheme, useStillDecorations } from '@/components/event-theme';
import { TopicInfo } from '@/components/screen-info';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, Stat, btn, fmt, fmtDate, input, pill } from '@/components/ui';
import { AddDialog, EventDialog } from './dialogs';
import {
  AUDIENCE,
  CATEGORY,
  EventIcon,
  EventPreview,
  LEVEL,
  longDay,
  monthName,
  shortDay,
  span,
  type AudienceName,
} from './parts';

type Tab = 'active' | 'upcoming' | 'past' | 'all';
const PAGE = 24;

export function SpecialEventsBoard({
  view,
  year,
  calendar,
}: {
  view: SpecialEventsView;
  year: number;
  calendar: Occurrence[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const event = view.events.find((e) => e.id === open);
  const here = (e: SpecialEventRow) => !e.countries.length || e.countries.includes(view.settings.country);
  const active = view.events.filter((e) => e.status === 'active' && e.enabled);
  const next = view.events
    .filter((e) => e.status === 'upcoming' && e.enabled && here(e) && e.level <= 2)
    .sort((a, b) => (a.next!.from < b.next!.from ? -1 : 1))[0];
  const healthy = view.places.every((p) => p.ready && (!p.run || p.run.ok));
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="On now" value={fmt(active.length)} hint="Counted over all countries" tone="teal" />
        <Stat
          label={`Next big day in ${countryName(view.settings.country)}`}
          value={<span className="text-[19px] leading-tight">{next?.name ?? '–'}</span>}
          hint={next ? `Theme starts ${longDay(next.next!.from)}` : undefined}
        />
        <Stat
          label="Events in the calendar"
          value={fmt(view.events.length)}
          hint={`${fmt(view.events.filter((e) => !e.enabled).length)} switched off`}
        />
        <Stat
          label="Automatic updates"
          value={<span className="text-[19px]">{healthy ? 'Working' : 'Needs a look'}</span>}
          hint="Dates daily, panels at once"
          tone={healthy ? 'teal' : undefined}
        />
      </div>
      {view.alerts.length ? (
        <div
          role="status"
          className="rise flex gap-3 rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-fg shadow-soft"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          <ul className="grid min-w-0 gap-1">
            {view.alerts.slice(0, 6).map((a) => (
              <li key={a}>{a}</li>
            ))}
            {view.alerts.length > 6 ? <li>And {view.alerts.length - 6} more.</li> : null}
          </ul>
        </div>
      ) : null}
      <Simulator view={view} year={year} calendar={calendar} onOpen={setOpen} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Places view={view} />
        <Override view={view} />
      </div>
      <Year view={view} year={year} calendar={calendar} onOpen={setOpen} />
      <List view={view} onOpen={setOpen} onAdd={() => setAdding(true)} />
      {event ? (
        <EventDialog key={event.id} event={event} canEdit={view.canEdit} onClose={() => setOpen(null)} />
      ) : null}
      {adding ? <AddDialog view={view} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

const countriesOf = (view: SpecialEventsView) =>
  [...new Set([view.settings.country, ...view.events.flatMap((e) => e.countries)])]
    .map((c) => [c, countryName(c)] as const)
    .sort((a, b) => a[1].localeCompare(b[1]));

function CountrySelect({
  view,
  value,
  onChange,
  all,
}: {
  view: SpecialEventsView;
  value: string;
  onChange: (c: string) => void;
  all?: boolean;
}) {
  const list = useMemo(() => countriesOf(view), [view]);
  return (
    <select
      aria-label="Country"
      className={`${input} !w-auto max-w-[12rem]`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {all ? <option value="">All countries</option> : null}
      {list.map(([c, n]) => (
        <option key={c} value={c}>
          {n}
        </option>
      ))}
    </select>
  );
}

function Simulator({
  view,
  year,
  calendar,
  onOpen,
}: {
  view: SpecialEventsView;
  year: number;
  calendar: Occurrence[];
  onOpen: (id: string) => void;
}) {
  const inYear = view.today.startsWith(String(year));
  const [day, setDay] = useState(inYear ? view.today : `${year}-01-01`);
  const [country, setCountry] = useState(view.settings.country);
  const [audience, setAudience] = useState<AudienceName>('consumer');
  const [phone, setPhone] = useState(false);
  const [main, setMain] = useState<string | null>(null);
  const picked = useCallback((id: string | null) => setMain(id), []);
  const shown = day.startsWith(String(year)) ? day : `${year}-01-01`;
  const step = (n: number) => {
    const to = addDays(shown, n);
    if (to.startsWith(String(year))) setDay(to);
  };
  const jump = () => {
    const found = calendar
      .filter(
        (o) =>
          o.start > shown &&
          o.level <= 2 &&
          o.start.startsWith(String(year)) &&
          appliesTo(o, { audience, country }),
      )
      .sort((a, b) => (a.start < b.start ? -1 : 1))[0];
    if (found) setDay(found.start);
    else toast(`No more big days in ${year}`);
  };
  const name = view.events.find((e) => e.id === main)?.name;
  return (
    <Card className="relative has-[[role=dialog]]:z-40">
      <CardHeader
        title={
          <span className="flex items-center gap-1.5">
            See any day
            <TopicInfo
              title="See any day"
              help={{
                why: 'Check what members will see before the day comes.',
                where: 'Only here on your screen. Members are not affected by the date you pick.',
                how: [
                  'Pick a date, a country and a dashboard.',
                  'Use the phone button to see the small screen.',
                  'Click the event name to see its details.',
                ],
              }}
            />
          </span>
        }
        hint="A live preview made with the same code the member dashboards run."
        action={
          <div className="flex gap-1.5">
            <button
              type="button"
              className={pill(!phone)}
              aria-pressed={!phone}
              onClick={() => setPhone(false)}
            >
              <Monitor className="size-3.5" aria-hidden /> Desktop
            </button>
            <button type="button" className={pill(phone)} aria-pressed={phone} onClick={() => setPhone(true)}>
              <Smartphone className="size-3.5" aria-hidden /> Phone
            </button>
          </div>
        }
      />
      <div className="grid gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn.secondary} aria-label="Day before" onClick={() => step(-1)}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <input
            type="date"
            aria-label="Date"
            className={`${input} !w-auto`}
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            value={shown}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
          <button type="button" className={btn.secondary} aria-label="Day after" onClick={() => step(1)}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
          <button type="button" className={btn.secondary} onClick={jump}>
            Next big day
          </button>
          <CountrySelect view={view} value={country} onChange={setCountry} />
          <select
            aria-label="Dashboard"
            className={`${input} !w-auto`}
            value={audience}
            onChange={(e) => setAudience(e.target.value as AudienceName)}
          >
            {Object.entries(AUDIENCE).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <EventPreview
          events={calendar}
          day={shown}
          country={country}
          audience={audience}
          phone={phone}
          onPick={picked}
        />
        <p className="text-[12.5px] text-fg-3" aria-live="polite">
          {longDay(shown)}:{' '}
          {main && name ? (
            <button
              type="button"
              className="font-semibold text-accent hover:underline"
              onClick={() => onOpen(main)}
            >
              {name}
            </button>
          ) : (
            'an ordinary day, the dashboard keeps its normal look.'
          )}
        </p>
      </div>
    </Card>
  );
}

function useSave(view: SpecialEventsView) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (patch: Partial<SpecialEventsView['settings']>, reason: string, done: string) =>
    start(async () => {
      const r = await eventSettingsAction({ ...view.settings, ...patch, reason });
      if (!r.ok) return void toast.error(r.error);
      toast.success(done);
      router.refresh();
    });
  return { pending, save };
}

function Places({ view }: { view: SpecialEventsView }) {
  const router = useRouter();
  const { pending, save } = useSave(view);
  const [syncing, start] = useTransition();
  const { prefs, setPrefs } = useEventTheme();
  const [still, setStill] = useStillDecorations();
  const sync = () =>
    start(async () => {
      const r = await eventSyncAction();
      if (!r.ok) return void toast.error(r.error);
      toast[r.data.alerts.length ? 'warning' : 'success'](
        r.data.alerts.length ? 'Done, but something needs a look' : 'Dates checked and panels updated',
      );
      router.refresh();
    });
  return (
    <Card className="relative has-[[role=dialog]]:z-40">
      <CardHeader
        title={
          <span className="flex items-center gap-1.5">
            Where themes show
            <TopicInfo
              title="Where themes show"
              help={{
                why: 'See that every panel holds the newest calendar, and switch one off when needed.',
                where:
                  'MADP sends each panel the next 5 months of events. The panel then changes its dashboards itself, on each member’s own date.',
                how: [
                  'The daily update is automatic.',
                  'Press Update now to do it at once.',
                  'A panel that was not reachable is tried again every 30 minutes.',
                ],
              }}
            />
          </span>
        }
        hint="MADP checks the dates and updates the panels by itself."
        action={
          view.canEdit ? (
            <button type="button" className={btn.secondary} disabled={syncing} onClick={sync}>
              <RefreshCw
                className={`size-4 ${syncing ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden
              />{' '}
              {syncing ? 'Updating…' : 'Update now'}
            </button>
          ) : null
        }
      />
      <ul className="divide-y divide-border">
        {view.places.map((p) => (
          <li key={p.place} className="flex flex-wrap items-center gap-3 px-5 py-3">
            {p.place === 'console' ? (
              <span
                className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[var(--v1)] to-[var(--v3)] text-[13px] font-bold text-white"
                aria-hidden
              >
                M
              </span>
            ) : (
              <BrandLogo panel={p.place} label={p.name} size={32} />
            )}
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-semibold text-fg">{p.name}</p>
              <p className="text-[12px] text-fg-3">
                {p.place === 'console'
                  ? 'This admin console'
                  : !p.ready
                    ? 'Waiting for the panel’s new version'
                    : p.run
                      ? p.run.ok
                        ? `${p.run.message}. Sent ${fmtDate(p.run.at)}`
                        : p.run.message
                      : 'Not sent yet'}
              </p>
            </div>
            {p.place === 'console' ? null : p.ready && p.upToDate ? (
              <Badge tone="teal">
                <CheckCircle2 className="size-3" aria-hidden /> Up to date
              </Badge>
            ) : (
              <Badge tone="warn">{p.ready ? 'Update pending' : 'Not connected yet'}</Badge>
            )}
            <Toggle
              on={p.on}
              pending={pending}
              readOnly={!view.canEdit}
              label={`Event themes on ${p.name}`}
              onClick={() =>
                save(
                  { places: { ...view.settings.places, [p.place]: !p.on } },
                  `Themes ${p.on ? 'off' : 'on'} for ${p.name}`,
                  `${p.name}: themes ${p.on ? 'off' : 'on'}`,
                )
              }
            />
          </li>
        ))}
      </ul>
      <div className="grid gap-2 border-t border-border px-5 py-3 text-[12.5px]">
        <p className="font-semibold text-fg-2">Holiday calendars that check the moving dates</p>
        <ul className="grid gap-1 text-fg-3">
          {view.calendars.map((c) => (
            <li key={c.job} className="flex flex-wrap items-center gap-x-2">
              <span
                className={`size-2 rounded-full ${c.ok ? 'bg-teal' : c.at ? 'bg-danger' : 'bg-fg-3/40'}`}
                aria-hidden
              />
              <span className="text-fg-2">{c.name}</span>
              <span>
                {c.message}
                {c.at ? `, ${fmtDate(c.at)}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3 text-[12.5px] text-fg-2">
        <label className="flex items-center gap-2">
          Console country
          <select
            className={`${input} !w-auto !py-1`}
            disabled={!view.canEdit || pending}
            value={view.settings.country}
            onChange={(e) => save({ country: e.target.value }, 'Console country changed', 'Saved')}
          >
            {countriesOf(view).map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          On my console
          <select
            className={`${input} !w-auto !py-1`}
            value={prefs.mode}
            onChange={(e) => setPrefs({ mode: e.target.value as typeof prefs.mode, hidden: [] })}
          >
            <option value="all">All special days</option>
            <option value="essential">Without religious and cultural days</option>
            <option value="off">None</option>
          </select>
        </label>
        <label className="flex items-center gap-2" title="Background, colours and icons stay. Nothing moves.">
          <input type="checkbox" checked={still} onChange={(e) => setStill(e.target.checked)} />
          Keep decorations still on my screen
        </label>
      </div>
    </Card>
  );
}

function Override({ view }: { view: SpecialEventsView }) {
  const { settings } = view;
  const { pending, save } = useSave(view);
  const running = settings.forceEventId || settings.pause;
  const [mode, setMode] = useState<'force' | 'pause'>('force');
  const [id, setId] = useState('');
  const [until, setUntil] = useState(view.today);
  const [reason, setReason] = useState('');
  const names = useMemo(() => [...view.events].sort((a, b) => a.name.localeCompare(b.name)), [view.events]);
  return (
    <Card className="relative has-[[role=dialog]]:z-40">
      <CardHeader
        title={
          <span className="flex items-center gap-1.5">
            Manual override
            <TopicInfo
              title="Manual override"
              help={{
                why: 'For exceptions only, such as a sudden national event or a day of mourning.',
                where:
                  'All panels and this console, for every country, from now until the end of the chosen day.',
                how: [
                  'Show one event everywhere, or pause all themes.',
                  'Choose the last day. It ends by itself.',
                  'Press End now to go back to automatic earlier.',
                ],
              }}
            />
          </span>
        }
        hint="Normally you never need this. The calendar runs by itself."
      />
      <div className="grid gap-3 p-5">
        {running ? (
          <div className="grid gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-[13px] text-fg">
            <p>
              <b>
                {settings.pause
                  ? 'All themes are paused'
                  : `${view.events.find((e) => e.id === settings.forceEventId)?.name ?? 'One event'} shows everywhere`}
              </b>{' '}
              until {longDay(settings.overrideUntil!)}.
            </p>
            {view.canEdit ? (
              <button
                type="button"
                className={`${btn.primary} justify-self-start`}
                disabled={pending}
                onClick={() =>
                  save(
                    { forceEventId: null, pause: false, overrideUntil: null },
                    'Override ended',
                    'Back to automatic',
                  )
                }
              >
                End now
              </button>
            ) : null}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-[13px] text-fg-2">
            <CheckCircle2 className="size-4 text-teal" aria-hidden /> Automatic. No override is running.
          </p>
        )}
        {view.canEdit ? (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={pill(mode === 'force')}
                aria-pressed={mode === 'force'}
                onClick={() => setMode('force')}
              >
                Show one event
              </button>
              <button
                type="button"
                className={pill(mode === 'pause')}
                aria-pressed={mode === 'pause'}
                onClick={() => setMode('pause')}
              >
                Pause all themes
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {mode === 'force' ? (
                <label className="text-[13px] font-medium">
                  Event
                  <select className={`${input} mt-1`} value={id} onChange={(e) => setId(e.target.value)}>
                    <option value="">Choose…</option>
                    {names.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="text-[13px] font-medium">
                Last day
                <input
                  type="date"
                  className={`${input} mt-1`}
                  min={view.today}
                  max={addDays(view.today, 60)}
                  value={until}
                  onChange={(e) => setUntil(e.target.value)}
                />
              </label>
            </div>
            <label className="text-[13px] font-medium">
              Reason (goes into the audit log)
              <input
                className={`${input} mt-1`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. National day of mourning"
              />
            </label>
            <button
              type="button"
              className={`${btn.primary} justify-self-start`}
              disabled={pending || !until || reason.trim().length < 3 || (mode === 'force' && !id)}
              onClick={() =>
                save(
                  {
                    forceEventId: mode === 'force' ? id : null,
                    pause: mode === 'pause',
                    overrideUntil: until,
                  },
                  reason,
                  'Override started on all dashboards',
                )
              }
            >
              Start override
            </button>
          </>
        ) : null}
      </div>
    </Card>
  );
}

function Year({
  view,
  year,
  calendar,
  onOpen,
}: {
  view: SpecialEventsView;
  year: number;
  calendar: Occurrence[];
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const [country, setCountry] = useState(view.settings.country);
  const [category, setCategory] = useState('');
  const [all, setAll] = useState<number[]>([]);
  const now = Number(view.today.slice(0, 4));
  const months = useMemo(() => {
    const seen = new Set<string>();
    const list = calendar.filter((o) => {
      const key = `${o.id}|${o.start}`;
      const ok =
        o.start.startsWith(String(year)) &&
        (!category || o.category === category) &&
        (!country ||
          ((!o.countries.length || o.countries.includes(country)) && !o.except?.includes(country))) &&
        !seen.has(key);
      if (ok) seen.add(key);
      return ok;
    });
    return Array.from({ length: 12 }, (_, i) => {
      const m = `${year}-${String(i + 1).padStart(2, '0')}`;
      return list
        .filter((o) => o.start.startsWith(m))
        .sort(
          (a, b) =>
            (a.level === 4 ? -1 : 0) - (b.level === 4 ? -1 : 0) ||
            (a.start < b.start ? -1 : a.start > b.start ? 1 : a.level - b.level),
        );
    });
  }, [calendar, country, category, year]);
  return (
    <Card>
      <CardHeader
        title={`Calendar ${year}`}
        hint={`${fmt(months.flat().length)} days${country ? ` for ${countryName(country)}` : ' over all countries'}. Bold ones are major.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Year"
              className={`${input} !w-auto`}
              value={year}
              onChange={(e) => router.push(`/special-events?year=${e.target.value}`, { scroll: false })}
            >
              {Array.from({ length: 7 }, (_, i) => now - 1 + i).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <CountrySelect view={view} value={country} onChange={setCountry} all />
          </div>
        }
      />
      <div className="flex flex-wrap gap-2 px-5 pt-4">
        <button type="button" className={pill(!category)} onClick={() => setCategory('')}>
          All
        </button>
        {Object.entries(CATEGORY).map(([k, c]) => (
          <button key={k} type="button" className={pill(category === k)} onClick={() => setCategory(k)}>
            <span className="size-2 rounded-full" style={{ background: c.colour }} aria-hidden /> {c.label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
        {months.map((list, i) => {
          const start = `${year}-${String(i + 1).padStart(2, '0')}-01`;
          const full = all.includes(i);
          const current = view.today.slice(0, 7) === start.slice(0, 7);
          return (
            <section
              key={start}
              className={`rounded-2xl border bg-surface p-3.5 ${current ? 'border-accent shadow-lift' : 'border-border'}`}
            >
              <h3 className="mb-2 flex items-center gap-2 text-[13.5px] font-bold text-fg">
                <CalendarDays className="size-4 text-accent" aria-hidden /> {monthName(start)}
                <span className="num ml-auto text-[11px] font-semibold text-fg-3">{list.length}</span>
              </h3>
              <ul className="grid gap-0.5">
                {(full ? list : list.slice(0, 9)).map((o) => (
                  <li key={`${o.id}${o.start}`}>
                    <button
                      type="button"
                      onClick={() => onOpen(o.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12.5px] transition hover:bg-accent-soft"
                    >
                      <span className="num w-11 shrink-0 text-[11.5px] text-fg-3">
                        {o.level === 4 ? 'Month' : shortDay(o.start)}
                      </span>
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: CATEGORY[o.category].colour }}
                        aria-hidden
                      />
                      <span
                        className={`min-w-0 truncate ${o.level === 1 ? 'font-bold text-fg' : 'text-fg-2'}`}
                      >
                        {o.name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {list.length > 9 ? (
                <button
                  type="button"
                  className="mt-1 px-1.5 text-[12px] font-semibold text-accent hover:underline"
                  onClick={() => setAll((a) => (full ? a.filter((x) => x !== i) : [...a, i]))}
                >
                  {full ? 'Show fewer' : `Show ${list.length - 9} more`}
                </button>
              ) : null}
              {!list.length ? (
                <p className="px-1.5 text-[12px] text-fg-3">Nothing with these filters.</p>
              ) : null}
            </section>
          );
        })}
      </div>
    </Card>
  );
}

function List({
  view,
  onOpen,
  onAdd,
}: {
  view: SpecialEventsView;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const [tab, setTab] = useState<Tab>('active');
  const [country, setCountry] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const found = view.events.filter(
    (e) =>
      (!country || !e.countries.length || e.countries.includes(country)) &&
      `${e.name} ${CATEGORY[e.category].label} ${e.source}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  // "Past" lists what ended in the last 60 days as well: a yearly event is never over for good.
  const since = addDays(view.today, -60);
  const inTab = (e: SpecialEventRow, t: Tab) =>
    t === 'all' ||
    (t === 'past'
      ? e.status === 'past' || (e.status === 'upcoming' && !!e.last && e.last.end >= since)
      : e.status === t);
  const when = (e: SpecialEventRow) => (tab === 'past' ? e.last?.end : e.next?.from) ?? '9999';
  const list = found
    .filter((e) => inTab(e, tab))
    .sort(
      (a, b) =>
        (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : a.name.localeCompare(b.name)) *
        (tab === 'past' ? -1 : 1),
    );
  const tabs: [Tab, string][] = [
    ['active', 'On now'],
    ['upcoming', 'Coming up'],
    ['past', 'Just over'],
    ['all', 'All events'],
  ];
  return (
    <Card>
      <CardHeader
        title="Events and their designs"
        hint="Click one to see its animation, its dates and its switches."
        action={
          view.canEdit ? (
            <button type="button" className={btn.primary} onClick={onAdd}>
              <Plus className="size-4" aria-hidden /> Add an event
            </button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {tabs.map(([t, l]) => (
          <button
            key={t}
            type="button"
            className={pill(tab === t)}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setPage(1);
            }}
          >
            {l} <span className="num opacity-75">{found.filter((e) => inTab(e, t)).length}</span>
          </button>
        ))}
        <span className="grow" />
        <input
          type="search"
          aria-label="Search events"
          placeholder="Search events"
          className={`${input} !w-auto min-w-0 max-w-full`}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <CountrySelect view={view} value={country} onChange={setCountry} all />
      </div>
      {list.length ? (
        <ul className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.slice(0, page * PAGE).map((e) => {
            const d = tab === 'past' ? e.last : e.next;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => onOpen(e.id)}
                  className={`flex h-full w-full items-start gap-3 rounded-2xl border border-border bg-surface p-3.5 text-left shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift ${e.enabled ? '' : 'opacity-60'}`}
                >
                  <EventIcon theme={e.theme} size={46} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold leading-snug text-fg">{e.name}</span>
                    <span className="mt-0.5 block text-[12px] text-fg-3">
                      {d ? span(d.start, d.end) : 'No more dates'}
                    </span>
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      <Badge>{LEVEL[e.level]}</Badge>
                      <span className="inline-flex items-center gap-1 text-[11px] text-fg-3">
                        <span
                          className="size-2 rounded-full"
                          style={{ background: CATEGORY[e.category].colour }}
                          aria-hidden
                        />{' '}
                        {CATEGORY[e.category].label}
                      </span>
                      {e.status === 'active' && e.enabled ? <Badge tone="teal">On now</Badge> : null}
                      {!e.enabled ? <Badge tone="danger">Off</Badge> : null}
                      {e.own ? <Badge tone="accent">Added by you</Badge> : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No events here">Try another tab or clear the search.</EmptyState>
      )}
      {list.length > page * PAGE ? (
        <div className="px-5 pb-5">
          <button type="button" className={btn.secondary} onClick={() => setPage((p) => p + 1)}>
            Show more ({fmt(list.length - page * PAGE)} left)
          </button>
        </div>
      ) : null}
    </Card>
  );
}

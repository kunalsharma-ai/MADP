'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  SPECIAL_EVENT_AUDIENCES,
  SpecialEventCreate,
  type SpecialEventRow,
  type SpecialEventsView,
} from '@madp/contracts';
import { designTheme, type Occurrence } from '@madp/event-themes';
import { playOpening } from '@madp/event-themes/runtime';
import { eventCreateAction, eventDeleteAction, eventSaveAction } from '@/app/special-event-actions';
import { countryName } from '@/components/country';
import { SmallModal } from '@/components/small-modal';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, btn, input } from '@/components/ui';
import { AUDIENCE, CATEGORY, EventPreview, LEVEL, longDay, span, type AudienceName } from './parts';

const PRIORITY: [number, string][] = [
  [-60, 'Lower'],
  [0, 'Normal'],
  [60, 'Higher'],
];
/** One event as if it were on, for its preview. */
const alone = (
  e: Pick<SpecialEventRow, 'id' | 'name' | 'category' | 'level' | 'tone' | 'greeting' | 'message' | 'theme'>,
  day: string,
): Occurrence => {
  const { id, name, category, level, tone, greeting, message, theme } = e;
  return {
    id,
    name,
    category,
    level,
    tone,
    greeting,
    message,
    theme,
    start: day,
    end: day,
    from: day,
    to: day,
    countries: [],
    audiences: [],
    cultural: false,
    boost: 0,
  };
};

export function EventDialog({
  event: e,
  canEdit,
  onClose,
}: {
  event: SpecialEventRow;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [enabled, setEnabled] = useState(e.enabled);
  const [boost, setBoost] = useState(
    PRIORITY.reduce((a, [v]) => (Math.abs(v - e.boost) < Math.abs(a - e.boost) ? v : a), 0),
  );
  const [date, setDate] = useState(e.next?.start ?? '');
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const [events] = useState(() => [alone(e, e.next?.start ?? e.last?.start ?? '2027-01-01')]);
  const moved = !!e.next && !!date && date !== e.next.start;
  const changed = enabled !== e.enabled || boost !== e.boost || moved;
  const act = (run: () => ReturnType<typeof eventSaveAction>, done: string) =>
    start(async () => {
      const r = await run();
      if (!r.ok) return void toast.error(r.error);
      toast.success(done);
      onClose();
    });
  const save = (day?: string | null) =>
    act(
      () =>
        eventSaveAction(e.id, {
          enabled,
          boost,
          reason: reason.trim() || 'Date set back to the automatic one',
          ...(e.next && day !== undefined ? { date: { key: e.next.key, day } } : {}),
        }),
      'Saved and sent to the panels',
    );
  const facts: [string, string][] = [
    ['Category', CATEGORY[e.category].label],
    ['Importance', `${LEVEL[e.level]}${e.lead ? `, starts ${e.lead} days early` : ''}`],
    ['Next date', e.next ? span(e.next.start, e.next.end) : 'No more dates'],
    ['Theme shows', e.next ? span(e.next.from, e.next.to) : '–'],
    ['Last time', e.last ? span(e.last.start, e.last.end) : '–'],
    ['Countries', e.countries.length ? e.countries.map(countryName).join(', ') : 'Every country'],
    [
      'Dashboards',
      e.audiences.length ? e.audiences.map((a) => AUDIENCE[a as AudienceName]).join(', ') : 'All dashboards',
    ],
    [
      'Date comes from',
      e.next?.dateFrom === 'admin'
        ? 'Set by an admin'
        : e.next?.dateFrom === 'calendar'
          ? 'Confirmed by the holiday calendar'
          : e.movable
            ? 'Calculated; the official date can differ by a day'
            : 'Fixed rule',
    ],
    ['Source', e.source],
  ];
  return (
    <SmallModal title={e.name} onClose={onClose}>
      <div className="grid gap-4">
        <EventPreview events={events} day={events[0]!.start} country="" audience="consumer" />
        <button
          type="button"
          className={`${btn.secondary} justify-self-start`}
          onClick={() => playOpening({ theme: e.theme, tone: e.tone, audience: 'consumer' })}
        >
          Play the entrance animation
        </button>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-fg-3">{k}</dt>
              <dd className="min-w-0 break-words font-medium text-fg">{v}</dd>
            </div>
          ))}
        </dl>
        {canEdit ? (
          <div className="grid gap-3 rounded-2xl border border-border bg-surface-2/50 p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              <Toggle on={enabled} onClick={() => setEnabled((v) => !v)} label={`Theme for ${e.name}`} />
              <ToggleLabel on={enabled} onText="Shows on dashboards" offText="Switched off" />
            </div>
            <label className="text-[13px] font-medium">
              Priority when two events fall together
              <select
                className={`${input} mt-1`}
                value={boost}
                onChange={(x) => setBoost(Number(x.target.value))}
              >
                {PRIORITY.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {e.next ? (
              <label className="text-[13px] font-medium">
                Date this time
                <input
                  type="date"
                  className={`${input} mt-1`}
                  value={date}
                  onChange={(x) => setDate(x.target.value)}
                />
                <span className="text-[11px] font-normal text-fg-3">
                  Only this one appearance changes. Other years stay automatic.
                </span>
              </label>
            ) : null}
            <label className="text-[13px] font-medium">
              Reason (goes into the audit log)
              <input
                className={`${input} mt-1`}
                value={reason}
                onChange={(x) => setReason(x.target.value)}
                placeholder="e.g. Government announced the date"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.primary}
                disabled={pending || !changed || reason.trim().length < 3}
                onClick={() => save(moved ? date : undefined)}
              >
                {pending ? 'Saving…' : 'Save'}
              </button>
              {e.next?.dateFrom === 'admin' ? (
                <button type="button" className={btn.secondary} disabled={pending} onClick={() => save(null)}>
                  Use the automatic date again
                </button>
              ) : null}
              {e.own ? (
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={pending}
                  onClick={() => act(() => eventDeleteAction(e.id), `${e.name} removed`)}
                >
                  Remove this event
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </SmallModal>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2027, i, 1))),
);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function AddDialog({ view, onClose }: { view: SpecialEventsView; onClose: () => void }) {
  const [f, setF] = useState({
    name: '',
    category: 'community' as SpecialEventRow['category'],
    level: 2 as SpecialEventRow['level'],
    tone: 'celebration' as SpecialEventRow['tone'],
    kind: 'fixed' as 'fixed' | 'nth' | 'once',
    m: 1,
    d: 1,
    w: 0,
    n: 1,
    day: view.today,
    days: 1,
    countries: '',
    audiences: [] as AudienceName[],
    greeting: '',
    message: '',
    colour: '',
    reason: '',
  });
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((o) => ({ ...o, [k]: v }));
  const body = {
    name: f.name,
    category: f.category,
    level: f.level,
    tone: f.tone,
    rule:
      f.kind === 'once'
        ? { k: 'once' as const, day: f.day }
        : f.kind === 'fixed'
          ? { k: 'fixed' as const, m: f.m, d: f.d }
          : { k: 'nth' as const, m: f.m, w: f.w, n: f.n },
    days: f.days,
    countries: f.countries
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean),
    audiences: f.audiences,
    cultural: f.category === 'festival',
    greeting: f.greeting,
    message: f.message,
    ...(f.colour ? { colour: f.colour } : {}),
    reason: f.reason,
  };
  const check = SpecialEventCreate.safeParse(body);
  const theme = designTheme(`own-${f.name}`, f.name || 'Event', f.category, f.tone, f.colour || undefined);
  const events = [
    alone(
      {
        id: 'own',
        name: f.name || 'Your event',
        category: f.category,
        level: f.level,
        tone: f.tone,
        greeting: f.greeting || 'Your greeting',
        message: f.message || 'Your message to members.',
        theme,
      },
      view.today,
    ),
  ];
  const [key, setKey] = useState('');
  const now = JSON.stringify(events);
  const [shown, setShown] = useState(events);
  if (key !== now) {
    setKey(now);
    setShown(events);
  }
  const field = 'text-[13px] font-medium';
  const save = () =>
    start(async () => {
      if (!check.success) return;
      const r = await eventCreateAction(check.data);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${f.name} added. Every dashboard shows it on its day.`);
      onClose();
    });
  return (
    <SmallModal title="Add an event" onClose={onClose}>
      <div className="grid gap-3">
        <EventPreview events={shown} day={view.today} country="" audience="consumer" />
        <p className="text-[12px] text-fg-3">
          The design is made for you from the name, category and mood. Pick a colour to change it.
        </p>
        <label className={field}>
          Name
          <input
            className={`${input} mt-1`}
            maxLength={80}
            value={f.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={field}>
            Category
            <select
              className={`${input} mt-1`}
              value={f.category}
              onChange={(e) => set('category', e.target.value as typeof f.category)}
            >
              {Object.entries(CATEGORY).map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            Importance
            <select
              className={`${input} mt-1`}
              value={f.level}
              onChange={(e) => set('level', Number(e.target.value) as typeof f.level)}
            >
              <option value={1}>Major, starts 7 days early</option>
              <option value={2}>Important, on the day</option>
              <option value={3}>Minor, on the day</option>
            </select>
          </label>
          <label className={field}>
            Mood
            <select
              className={`${input} mt-1`}
              value={f.tone}
              onChange={(e) => set('tone', e.target.value as typeof f.tone)}
            >
              <option value="celebration">Festive</option>
              <option value="awareness">Awareness</option>
              <option value="solemn">Quiet and respectful</option>
            </select>
          </label>
          <label className={field}>
            Colour (optional)
            <span className="mt-1 flex items-center gap-2">
              <input
                type="color"
                className="h-9 w-14 rounded-lg border border-border bg-surface"
                value={f.colour || '#6366f1'}
                onChange={(e) => set('colour', e.target.value)}
              />
              {f.colour ? (
                <button type="button" className={btn.ghost} onClick={() => set('colour', '')}>
                  Automatic
                </button>
              ) : (
                <span className="text-[12px] font-normal text-fg-3">Automatic</span>
              )}
            </span>
          </label>
          <label className={field}>
            When
            <select
              className={`${input} mt-1`}
              value={f.kind}
              onChange={(e) => set('kind', e.target.value as typeof f.kind)}
            >
              <option value="fixed">Same date every year</option>
              <option value="nth">A weekday, e.g. second Sunday</option>
              <option value="once">Once</option>
            </select>
          </label>
          {f.kind === 'once' ? (
            <label className={field}>
              Date
              <input
                type="date"
                className={`${input} mt-1`}
                min={view.today}
                value={f.day}
                onChange={(e) => set('day', e.target.value)}
              />
            </label>
          ) : (
            <label className={field}>
              Month
              <select
                className={`${input} mt-1`}
                value={f.m}
                onChange={(e) => set('m', Number(e.target.value))}
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}
          {f.kind === 'fixed' ? (
            <label className={field}>
              Day of the month
              <input
                type="number"
                min={1}
                max={31}
                className={`${input} mt-1`}
                value={f.d}
                onChange={(e) => set('d', Number(e.target.value))}
              />
            </label>
          ) : null}
          {f.kind === 'nth' ? (
            <>
              <label className={field}>
                Which
                <select
                  className={`${input} mt-1`}
                  value={f.n}
                  onChange={(e) => set('n', Number(e.target.value))}
                >
                  {[
                    [1, 'First'],
                    [2, 'Second'],
                    [3, 'Third'],
                    [4, 'Fourth'],
                    [-1, 'Last'],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className={field}>
                Weekday
                <select
                  className={`${input} mt-1`}
                  value={f.w}
                  onChange={(e) => set('w', Number(e.target.value))}
                >
                  {WEEKDAYS.map((w, i) => (
                    <option key={w} value={i}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}
          <label className={field}>
            How many days
            <input
              type="number"
              min={1}
              max={31}
              className={`${input} mt-1`}
              value={f.days}
              onChange={(e) => set('days', Number(e.target.value))}
            />
          </label>
          <label className={field}>
            Countries (empty = all)
            <input
              className={`${input} mt-1`}
              placeholder="IN, US"
              value={f.countries}
              onChange={(e) => set('countries', e.target.value)}
            />
          </label>
        </div>
        <fieldset className={field}>
          <legend>Dashboards (none picked = all)</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5 font-normal">
            {SPECIAL_EVENT_AUDIENCES.map((a) => (
              <label key={a} className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={f.audiences.includes(a)}
                  onChange={(e) =>
                    set(
                      'audiences',
                      e.target.checked ? [...f.audiences, a] : f.audiences.filter((x) => x !== a),
                    )
                  }
                />
                {AUDIENCE[a]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={field}>
          Greeting
          <input
            className={`${input} mt-1`}
            maxLength={90}
            value={f.greeting}
            onChange={(e) => set('greeting', e.target.value)}
            placeholder="Happy birthday to us, {name}"
          />
        </label>
        <label className={field}>
          Message
          <textarea
            rows={2}
            className={`${input} mt-1`}
            maxLength={200}
            value={f.message}
            onChange={(e) => set('message', e.target.value)}
          />
        </label>
        <label className={field}>
          Reason (goes into the audit log)
          <input
            className={`${input} mt-1`}
            value={f.reason}
            onChange={(e) => set('reason', e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btn.primary} disabled={pending || !check.success} onClick={save}>
            {pending ? 'Adding…' : 'Add event'}
          </button>
          {!check.success && f.name && f.reason ? (
            <Badge tone="warn">
              {check.error.issues[0]?.path.join(' ')}: {check.error.issues[0]?.message}
            </Badge>
          ) : null}
          {f.kind === 'once' ? (
            <span className="text-[12px] text-fg-3">Shows on {longDay(f.day)}</span>
          ) : null}
        </div>
      </div>
    </SmallModal>
  );
}

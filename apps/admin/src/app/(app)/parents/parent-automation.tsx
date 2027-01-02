'use client';

import { FEATURE_HELP } from '@/lib/feature-help';
import type { TopicHelp } from '@/components/screen-info';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Workflow } from 'lucide-react';
import {
  PARENT_ASK_GAP_DAYS,
  PARENT_MAX_ASKS,
  type ParentAutoOptions,
  type ParentAutoState,
} from '@madp/contracts';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, fmt, fmtDate, input } from '@/components/ui';
import { setParentAuto } from './actions';
import { CountryPicks, type CountryOption } from './country-picks';

const AFTER = [1, 2, 3, 5, 7, 10, 14, 21, 30];
const GAP = [PARENT_ASK_GAP_DAYS, 10, 14, 21, 30, 45, 60];
/** A value set another way stays pickable. */
const choices = (list: number[], now: number) => [...new Set([...list, now])].sort((a, b) => a - b);
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The automation: MADP asks new parents by itself. One switch per panel; its options open once it is on. */
export function ParentAutomation({
  auto,
  names,
  countries,
  canFlip,
  title = 'Automation: invite new parents by itself',
  hint = 'For parents who gave the permission for their teen but left the question about surveys open. Checked every hour. Turning it on never mails parents from before that moment: invite those by hand.',
  info = FEATURE_HELP.parentAuto,
  save = setParentAuto,
}: {
  auto: ParentAutoState[];
  names: Record<string, string>;
  countries: CountryOption[];
  canFlip: boolean;
  title?: string;
  hint?: string;
  info?: { title: string; help: TopicHelp };
  /** The server action behind the switch. */
  save?: typeof setParentAuto;
}) {
  return (
    <Card>
      <CardHeader title={title} hint={hint} info={info} />
      <ul className="grid items-start gap-3 px-5 py-4 lg:grid-cols-3">
        {auto.map((a) => (
          <Panel
            key={`${a.panel}${a.live}${JSON.stringify(a.options)}`}
            a={a}
            name={names[a.panel] ?? a.panel.toUpperCase()}
            countries={countries}
            canFlip={canFlip}
            save={save}
          />
        ))}
      </ul>
    </Card>
  );
}

function Panel({
  a,
  name,
  countries,
  canFlip,
  save,
}: {
  a: ParentAutoState;
  name: string;
  countries: CountryOption[];
  canFlip: boolean;
  save: typeof setParentAuto;
}) {
  const [on, setOn] = useState(a.live);
  const [o, setO] = useState<ParentAutoOptions>(a.options);
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const changed = on !== a.live || (on && JSON.stringify(o) !== JSON.stringify(a.options));
  const set = (x: Partial<ParentAutoOptions>) => setO((v) => ({ ...v, ...x }));
  const pick = (
    label: string,
    value: number,
    list: number[],
    text: (n: number) => string,
    key: keyof ParentAutoOptions,
  ) => (
    <label className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-fg-2">
      {label}
      <select
        className={`${input} !w-auto py-1 text-[13px]`}
        value={value}
        disabled={!canFlip || pending}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
      >
        {choices(list, value).map((n) => (
          <option key={n} value={n}>
            {text(n)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <li className="grid min-w-0 content-start gap-3 rounded-2xl border border-border bg-surface-2/40 p-4">
      <div className="flex items-center gap-3">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-xl text-white ${a.live ? 'bg-teal' : 'bg-fg-3/60'}`}
        >
          <Workflow className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[14px]">{name}</b>
          <span className="text-[12px] text-fg-3">
            {a.live ? `On since ${fmtDate(a.since)}` : 'Off: nobody is asked by itself'}
          </span>
        </div>
        <Toggle
          on={on}
          label={`${name}: invite new parents by itself`}
          readOnly={!canFlip}
          pending={pending || on !== a.live}
          onClick={() => setOn(!on)}
        />
      </div>
      {on ? (
        <div className="rise grid gap-2.5 border-t border-border pt-3">
          {pick('First mail after the permission', o.afterDays, AFTER, days, 'afterDays')}
          {pick(
            'How many mails in all',
            o.times,
            Array.from({ length: PARENT_MAX_ASKS }, (_, i) => i + 1),
            (n) => (n === 1 ? 'Only one' : `Up to ${n}`),
            'times',
          )}
          {o.times > 1 ? pick('Gap between them', o.gapDays, GAP, days, 'gapDays') : null}
          <div className="grid gap-1.5 text-[13px] text-fg-2">
            Countries
            {canFlip ? (
              <CountryPicks
                label={`${name}: only these countries`}
                value={o.countries}
                options={countries}
                onChange={(countries) => set({ countries })}
              />
            ) : (
              <span className="text-fg">
                {o.countries.length ? o.countries.join(', ').toUpperCase() : 'All countries'}
              </span>
            )}
          </div>
        </div>
      ) : null}
      {a.live ? (
        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-fg-3">
          <span>
            <b className="num text-fg">{fmt(a.asked)}</b> mails so far
          </span>
          <span aria-hidden>·</span>
          <span>
            <b className="num text-fg">{fmt(a.due)}</b> in the next hourly run
          </span>
          {a.sending ? null : <Badge tone="warn">Waits: e-mail sending is off</Badge>}
        </p>
      ) : null}
      {on && !a.live && !a.sending ? (
        <p className="text-[12px] text-fg-3">
          Mails go out only while{' '}
          <Link className="font-semibold text-accent hover:underline" href="/communications/sending">
            Sending control
          </Link>{' '}
          is on for {name}.
        </p>
      ) : null}
      {changed ? (
        <div className="rise grid gap-2">
          <input
            className={`${input} text-[13px]`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            aria-label="Reason"
            placeholder="Reason (kept in the audit log)"
          />
          <div className="flex flex-wrap gap-2">
            <button
              className={btn.primary}
              disabled={pending || reason.trim().length < 5}
              onClick={() =>
                start(async () => {
                  const r = await save({
                    panel: a.panel,
                    live: on,
                    options: o,
                    reason: reason.trim(),
                  });
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(
                    `${name}: ${on === a.live ? 'options saved' : on ? 'automation is on' : 'automation is off'}`,
                  );
                })
              }
            >
              {on === a.live ? 'Save options' : on ? 'Turn on' : 'Turn off'}
            </button>
            <button
              className={btn.ghost}
              onClick={() => {
                setOn(a.live);
                setO(a.options);
                setReason('');
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

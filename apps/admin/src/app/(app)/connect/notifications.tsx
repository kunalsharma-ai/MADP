'use client';

import { useState } from 'react';
import { BellOff, BellRing, LifeBuoy, MessageSquare, Moon, ShieldCheck } from 'lucide-react';
import {
  CONNECT_NOTIFICATIONS,
  CONNECT_NOTIFICATION_KINDS,
  type ConnectNotificationKind,
  type ConnectNotificationRule,
  type ConnectNotificationsView,
} from '@madp/contracts';
import { saveNotificationsAction } from '@/app/connect-actions';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, input } from '@/components/ui';
import { SaveBar, useChange } from './parts';

const ALWAYS = [
  { icon: LifeBuoy, label: 'Support Team', hint: 'Every answer, and a message to everybody.' },
  { icon: MessageSquare, label: 'Messages', hint: 'One sound a minute for each chat.' },
  { icon: ShieldCheck, label: 'Account safety', hint: 'Also at night. Members can’t switch it off.' },
];
const NEVER = [
  'Somebody came online',
  'A profile was viewed',
  'A request was taken back',
  'News, books and new games',
];
const GROUPS = [
  {
    level: 'sound',
    title: 'Heard at once',
    hint: 'A pop-up with a sound, and a push when SampConnect is closed.',
  },
  {
    level: 'soft',
    title: 'Less urgent',
    hint: 'Heard a few times a day and never from 22:00 to 08:00 where the member lives. The rest waits in the bell.',
  },
  { level: 'bell', title: 'Only in the bell', hint: 'Never a sound or a push.' },
] as const;
const of = (level: (typeof GROUPS)[number]['level']) =>
  CONNECT_NOTIFICATION_KINDS.filter((k) => CONNECT_NOTIFICATIONS[k].level === level);
const good = (n: number) => Number.isInteger(n) && n >= 0 && n <= 20;

/** One switch with its word above it, as wide as a thumb on a phone. */
function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex w-16 flex-col items-center gap-1 text-[11.5px] text-fg-3">
      {label}
      {children}
    </span>
  );
}

export function NotificationsForm({ view, ro }: { view: ConnectNotificationsView; ro: boolean }) {
  const { pending, run } = useChange();
  const was = view.rules;
  const [d, setD] = useState(was);
  const set = (k: ConnectNotificationKind, v: Partial<ConnectNotificationRule>) =>
    setD((x) => ({ ...x, kinds: { ...x.kinds, [k]: { ...x.kinds[k], ...v } } }));
  const problem =
    good(d.softPerDay) && Object.values(d.kinds).every((r) => r.perDay === null || good(r.perDay))
      ? null
      : 'A daily limit is a whole number from 0 to 20.';
  return (
    <div className="flex flex-col gap-5">
      {view.supported ? null : (
        <p role="status" className="rounded-xl border border-border bg-surface px-5 py-4 text-[13.5px]">
          This SampConnect does not know these rules yet. Put its new version live first. Below is how it will
          start.
        </p>
      )}
      <Card>
        <CardHeader
          title="Always told"
          hint="These have no switch here. Each member still has their own for the Support Team and messages."
        />
        <ul className="grid gap-px overflow-hidden rounded-b-2xl bg-border sm:grid-cols-3">
          {ALWAYS.map(({ icon: Icon, label, hint }) => (
            <li key={label} className="flex gap-3 bg-surface px-5 py-4">
              <Icon size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <div>
                <p className="text-[13.5px] font-medium">{label}</p>
                <p className="text-xs text-fg-3">{hint}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader
          title="What members are told"
          hint="Off: nobody gets it. Without sound: it only waits in the bell. What a member switched off stays off."
        />
        {GROUPS.map(({ level, title, hint }) => (
          <section key={level} aria-label={title} className="border-t border-border first-of-type:border-t-0">
            <div className="flex flex-wrap items-center gap-3 bg-bg/60 px-5 py-3">
              {level === 'sound' ? (
                <BellRing size={17} className="text-accent" aria-hidden />
              ) : level === 'soft' ? (
                <Moon size={17} className="text-accent" aria-hidden />
              ) : (
                <BellOff size={17} className="text-fg-3" aria-hidden />
              )}
              <div className="min-w-56 flex-1">
                <p className="text-[13.5px] font-semibold">{title}</p>
                <p className="text-xs text-fg-3">{hint}</p>
              </div>
              {level === 'soft' ? (
                <label className="flex items-center gap-2 text-[12.5px] font-medium">
                  <span className="whitespace-nowrap">All together, a day</span>
                  <span className="w-20 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      className={`${input} num w-20`}
                      disabled={ro}
                      value={Number.isNaN(d.softPerDay) ? '' : d.softPerDay}
                      onChange={(e) => setD((x) => ({ ...x, softPerDay: e.target.valueAsNumber }))}
                    />
                  </span>
                </label>
              ) : null}
            </div>
            <ul className="divide-y divide-border">
              {of(level).map((k) => {
                const { label, hint: words } = CONNECT_NOTIFICATIONS[k];
                const r = d.kinds[k];
                return (
                  <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-56 flex-1">
                      <p className="text-[13.5px] font-medium">{label}</p>
                      <p className="text-xs text-fg-3">{words}</p>
                    </div>
                    <div className="flex items-start gap-3">
                      {level === 'soft' ? (
                        <label className="flex w-20 flex-col items-center gap-1 text-[11.5px] text-fg-3">
                          Most a day
                          <input
                            type="number"
                            min={0}
                            max={20}
                            placeholder="–"
                            aria-label={`${label}: most a day`}
                            className={`${input} num py-1`}
                            disabled={ro || !r.on || !r.sound}
                            value={r.perDay === null || Number.isNaN(r.perDay) ? '' : r.perDay}
                            onChange={(e) =>
                              set(k, { perDay: e.target.value === '' ? null : e.target.valueAsNumber })
                            }
                          />
                        </label>
                      ) : null}
                      {level === 'bell' ? null : (
                        <Labelled label="Sound">
                          <Toggle
                            on={r.on && r.sound}
                            readOnly={ro || !r.on}
                            pending={r.sound !== was.kinds[k].sound}
                            label={`${label}: sound`}
                            onClick={() => set(k, { sound: !r.sound })}
                          />
                        </Labelled>
                      )}
                      <Labelled label="On">
                        <Toggle
                          on={r.on}
                          readOnly={ro}
                          pending={r.on !== was.kinds[k].on}
                          label={label}
                          onClick={() => set(k, { on: !r.on })}
                        />
                      </Labelled>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="border-t border-border px-5 py-3 text-xs text-fg-3">
          Never told: {NEVER.join(' · ')}. Teens only hear the Support Team, account safety and new surveys.
        </p>
        {ro ? null : (
          <SaveBar
            pending={pending}
            changed={JSON.stringify(d) !== JSON.stringify(was)}
            problem={problem}
            onSave={(reason, clear) =>
              run(
                () => saveNotificationsAction({ ...d, reason }),
                'Saved for the full app and every panel',
                clear,
              )
            }
          />
        )}
      </Card>
    </div>
  );
}

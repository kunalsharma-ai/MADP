'use client';

import { FEATURE_HELP } from '@/lib/feature-help';
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Eye, MailQuestion, X } from 'lucide-react';
import {
  PARENT_ASK_GAP_DAYS,
  PARENT_MAX_ASKS,
  type ParentAskResult,
  type ParentAskSkip,
} from '@madp/contracts';
import { Card, CardHeader, btn, fmt, input } from '@/components/ui';
import { onScreen } from '@/lib/table-view';
import { askParents, previewAsk } from './actions';
import { CountryPicks, type CountryOption } from './country-picks';
import { parentsHref, type ParentFilter } from './parents-href';

/** The ticked parents, shared by the table and the card that asks them. */
export const Picks = createContext<{ ids: string[]; set: (f: (v: string[]) => string[]) => void }>({
  ids: [],
  set: () => {},
});
export function ParentPicks({ children }: { children: ReactNode }) {
  const [ids, set] = useState<string[]>([]);
  return <Picks.Provider value={{ ids, set }}>{children}</Picks.Provider>;
}
const box = 'size-4 cursor-pointer accent-[var(--accent)]';
export function TickParent({ id, name }: { id: string; name: string }) {
  const { ids, set } = useContext(Picks);
  return (
    <input
      type="checkbox"
      className={box}
      aria-label={`Tick ${name}`}
      checked={ids.includes(id)}
      onChange={(e) => set((v) => (e.target.checked ? [...v, id] : v.filter((x) => x !== id)))}
    />
  );
}
/** `all`: the rows of the table, in order. Ticks those on screen that can still be asked. */
export function TickAllParents({
  all,
  table = 'parents',
}: {
  all: { id: string; open: boolean }[];
  table?: string;
}) {
  const { ids, set } = useContext(Picks);
  return (
    <input
      type="checkbox"
      className={box}
      aria-label="Tick everybody on screen who has not answered"
      title="Tick everybody on screen who has not answered"
      checked={ids.length > 0}
      onChange={(e) =>
        set(() =>
          e.target.checked
            ? onScreen(table, all)
                .filter((x) => x.open)
                .map((x) => x.id)
            : [],
        )
      }
    />
  );
}

export function CountryFilter({ filter, options }: { filter: ParentFilter; options: CountryOption[] }) {
  const router = useRouter();
  return (
    <CountryPicks
      label="Show only a country"
      value={filter.countries}
      options={options}
      onChange={(countries) => router.push(parentsHref({ ...filter, countries }), { scroll: false })}
    />
  );
}

const SKIP: Record<ParentAskSkip, string> = {
  answered: 'already said yes or no',
  limit: `asked ${PARENT_MAX_ASKS} times already`,
  too_soon: `asked less than ${PARENT_ASK_GAP_DAYS} days ago`,
  opted_out: 'opted out of e-mails',
  no_email: 'no usable e-mail',
  demo: 'DEMO parent, never e-mailed',
  sending_off: 'e-mail sending is off, or the day’s limit is reached',
};
const MAX_TICKS = 1000;

/** "Would you like surveys too?": pick whom, read the mail, see who can be asked, then send. */
export function AskParents({
  canSend,
  filter,
  countries,
  panels,
}: {
  canSend: boolean;
  filter: ParentFilter;
  countries: CountryOption[];
  panels: { code: string; name: string }[];
}) {
  const { ids, set } = useContext(Picks);
  const answer = filter.answer === 'not_asked' || filter.answer === 'waiting' ? filter.answer : undefined;
  const to = ids.length
    ? { ids }
    : {
        ...(filter.panel ? { panel: filter.panel } : {}),
        ...(filter.countries.length ? { countries: filter.countries } : {}),
        ...(answer ? { answer } : {}),
      };
  const key = JSON.stringify(to);
  const who = ids.length
    ? `${fmt(ids.length)} ticked ${ids.length === 1 ? 'parent' : 'parents'}`
    : [
        filter.panel
          ? `Parents of ${panels.find((p) => p.code === filter.panel)?.name ?? filter.panel}`
          : 'Every parent',
        filter.countries.length
          ? `in ${filter.countries.map((c) => countries.find((x) => x.code === c)?.name ?? c.toUpperCase()).join(', ')}`
          : '',
        answer === 'waiting' ? 'asked before' : answer === 'not_asked' ? 'not asked yet' : '',
      ]
        .filter(Boolean)
        .join(' ');
  // A plan counts for the people it was made for, and is gone once others are picked.
  const [made, setMade] = useState<{ key: string; plan: ParentAskResult } | null>(null);
  const plan = made && (made.key === key || !made.plan.dryRun) ? made.plan : null;
  const [mail, setMail] = useState<{ subject: string; html: string; panel: string; time: number } | null>(
    null,
  );
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const show = (panel: string, time: number) =>
    start(async () => {
      const r = await previewAsk(panel, time);
      if (!r.ok) return void toast.error(r.error);
      setMail({ ...r.data, panel, time });
    });
  const skipped = Object.entries(plan?.skipped ?? {}) as [ParentAskSkip, number][];
  const tab = (on: boolean) =>
    `rounded-lg px-2.5 py-1 text-[12.5px] font-semibold ${on ? 'bg-accent text-white' : 'text-fg-2 hover:bg-surface-2'}`;
  return (
    <Card>
      <CardHeader
        title="Invite parents to say yes to surveys"
        info={FEATURE_HELP.parentInvite}
        hint={`Tick parents in the list, or use its filters. Only those who have not answered get the mail, at most ${PARENT_MAX_ASKS} times, ${PARENT_ASK_GAP_DAYS} days apart. After their yes they can also open a free account.`}
      />
      <div className="grid gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
          <span className="text-fg-3">To</span>
          <b className="min-w-0 break-words">{who}</b>
          {ids.length ? (
            <button className={btn.ghost} onClick={() => set(() => [])}>
              Untick all
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={btn.secondary}
            disabled={pending || !panels.length}
            onClick={() => show(filter.panel ?? panels[0]!.code, 1)}
          >
            <Eye className="size-4" aria-hidden /> See the mail
          </button>
          {canSend ? (
            <button
              className={btn.primary}
              disabled={pending || ids.length > MAX_TICKS}
              onClick={() =>
                start(async () => {
                  const r = await askParents(to, true);
                  if (!r.ok) return void toast.error(r.error);
                  setMade({ key, plan: r.data });
                })
              }
            >
              <MailQuestion className="size-4" aria-hidden /> Check who can be asked
            </button>
          ) : null}
        </div>
        {ids.length > MAX_TICKS ? (
          <p className="text-[12.5px] text-warn">
            At most {fmt(MAX_TICKS)} ticked parents at once. Use the filters for more.
          </p>
        ) : null}
        {plan ? (
          <div className="rise grid gap-3 rounded-2xl border border-border bg-surface-2/50 p-4">
            <p className="text-[14px]">
              <b className="num text-[22px] text-accent">{fmt(plan.asked)}</b>{' '}
              {plan.dryRun
                ? plan.asked === 1
                  ? 'parent can be asked now'
                  : 'parents can be asked now'
                : plan.asked === 1
                  ? 'parent was asked'
                  : 'parents were asked'}
            </p>
            {skipped.length ? (
              <ul className="flex flex-wrap gap-1.5 text-[12px]">
                {skipped.map(([k, n]) => (
                  <li
                    key={k}
                    className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-fg-2"
                  >
                    <b className="num">{fmt(n)}</b> {SKIP[k]}
                  </li>
                ))}
              </ul>
            ) : null}
            {plan.dryRun && plan.asked > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${input} min-w-0 flex-1 basis-64`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  aria-label="Reason"
                  placeholder="Reason (kept in the audit log)"
                />
                <button
                  className={btn.primary}
                  disabled={pending || reason.trim().length < 5}
                  onClick={() =>
                    start(async () => {
                      const r = await askParents({ ...to, reason: reason.trim() }, false);
                      if (!r.ok) return void toast.error(r.error);
                      setMade({ key, plan: r.data });
                      setReason('');
                      set(() => []);
                      toast.success(
                        `${fmt(r.data.asked)} ${r.data.asked === 1 ? 'mail is' : 'mails are'} in the queue`,
                      );
                    })
                  }
                >
                  Send to {fmt(plan.asked)}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {mail
        ? createPortal(
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
              onClick={() => setMail(null)}
            >
              <div
                role="dialog"
                aria-label="The mail to parents"
                className="rise flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lift"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold break-words">{mail.subject}</h3>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      <div className="flex gap-1" role="group" aria-label="Panel">
                        {panels.map((p) => (
                          <button
                            key={p.code}
                            className={tab(p.code === mail.panel)}
                            disabled={pending}
                            onClick={() => show(p.code, mail.time)}
                          >
                            {p.code.toUpperCase()}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1" role="group" aria-label="Which mail">
                        {['First', 'Second', 'Last'].map((x, i) => (
                          <button
                            key={x}
                            className={tab(mail.time === i + 1)}
                            disabled={pending}
                            onClick={() => show(mail.panel, i + 1)}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button className={btn.ghost} onClick={() => setMail(null)} aria-label="Close">
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <iframe
                  title="The mail to parents"
                  sandbox=""
                  srcDoc={mail.html}
                  className="h-[68vh] w-full border-0 bg-white"
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </Card>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  CONNECT_LINK_ACTIONS,
  CONNECT_LINK_RULES,
  ConnectWebsite,
  type ConnectLinkAction,
  type ConnectLinkPolicy,
  type ConnectLinkRecord,
  type ConnectLinkRule,
} from '@madp/contracts';
import {
  decideLinkAction,
  openLinkAction,
  saveLinkPolicyAction,
  websiteAction,
} from '@/app/connect-security-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { AskReason, SaveBar, useChange } from '../connect/parts';

const SWITCHES = [
  [
    'scan',
    'Check links',
    'Every link is checked before it is delivered, and a dangerous one is taken out. Off: only the websites you blocked yourself are taken out.',
  ],
  [
    'warn',
    'Ask before an unknown website opens',
    '“This website is not verified”, with the real address and “Continue to the website”.',
  ],
  ['reports', '“Report link” button', 'Members can report a link, and say when one was removed by mistake.'],
] as const;

export function LinkPolicyForm({ policy, ro }: { policy: ConnectLinkPolicy; ro: boolean }) {
  const { pending, run } = useChange();
  const [links, setLinks] = useState(policy.links);
  const [rules, setRules] = useState(policy.rules);
  const [days, setDays] = useState(String(policy.links.keepDays));
  const keepDays = Number(days);
  const bad = !Number.isInteger(keepDays) || keepDays < 30 || keepDays > 1095;
  const next = { links: { ...links, keepDays }, rules };
  const changed = JSON.stringify(next) !== JSON.stringify({ links: policy.links, rules: policy.rules });
  return (
    <Card>
      <CardHeader
        title="Settings"
        hint="For the SampConnect app and every panel at once. They work within seconds."
      />
      <ul className="divide-y divide-border border-t border-border">
        {SWITCHES.map(([k, name, hint]) => (
          <li key={k} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <Toggle
              on={links[k]}
              readOnly={ro}
              pending={links[k] !== policy.links[k]}
              label={name}
              onClick={() => setLinks({ ...links, [k]: !links[k] })}
            />
            <ToggleLabel on={links[k]} />
            <div className="min-w-60 flex-1">
              <p className="text-[13.5px] font-medium">{name}</p>
              <p className="text-xs text-fg-3">{hint}</p>
            </div>
          </li>
        ))}
        {(Object.entries(CONNECT_LINK_RULES) as [ConnectLinkRule, string][]).map(([k, name]) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <label className="text-[13.5px] font-medium" htmlFor={`rule-${k}`}>
              {name}
            </label>
            <select
              id={`rule-${k}`}
              className={`${input} w-full sm:w-56`}
              disabled={ro}
              value={rules[k]}
              onChange={(e) => setRules({ ...rules, [k]: e.target.value as ConnectLinkAction })}
            >
              {Object.entries(CONNECT_LINK_ACTIONS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </li>
        ))}
        <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <label className="text-[13.5px] font-medium" htmlFor="keep-days">
            Days records are kept
            <span className="block text-xs font-normal text-fg-3">
              30 to 1095. What still waits for a decision is never deleted.
            </span>
          </label>
          <input
            id="keep-days"
            className={`${input} w-full sm:w-56`}
            inputMode="numeric"
            disabled={ro}
            value={days}
            onChange={(e) => setDays(e.target.value.trim())}
          />
        </li>
      </ul>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={changed}
          problem={bad ? 'Days: a whole number from 30 to 1095.' : null}
          onSave={(reason, clear) =>
            run(
              () => saveLinkPolicyAction({ ...next, reason }),
              'Saved. SampConnect follows within seconds.',
              clear,
            )
          }
        />
      )}
    </Card>
  );
}

const KIND = {
  trust: {
    title: 'Trusted websites',
    hint: 'Links to these open at once, without a question, also when a downloaded list names the whole website. Leave out short links and websites where anybody can make a page.',
    empty: 'None yet.',
    add: 'Trust it',
  },
  block: {
    title: 'Blocked websites',
    hint: 'Links to these are always taken out, with all their subdomains.',
    empty: 'None yet. The downloaded lists work without this.',
    add: 'Block it',
  },
} as const;

export function Websites({ kind, sites, ro }: { kind: keyof typeof KIND; sites: string[]; ro: boolean }) {
  const { pending, run } = useChange();
  const [text, setText] = useState('');
  const [gone, setGone] = useState<string | null>(null);
  const words = KIND[kind];
  const site = ConnectWebsite.safeParse(text);
  const shown = [...sites].sort();
  return (
    <Card>
      <CardHeader title={`${words.title}: ${sites.length}`} hint={words.hint} />
      <ul className="flex max-h-80 flex-wrap gap-2 overflow-y-auto border-t border-border px-5 py-4">
        {shown.map((s) => (
          <li
            key={s}
            className="flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface-2 py-1 ps-3 pe-1.5 text-[13px]"
          >
            <span className="truncate">{s}</span>
            {ro ? (
              <span className="pe-1" />
            ) : (
              <button
                type="button"
                aria-label={`Remove ${s}`}
                className="grid size-6 place-items-center rounded-full text-fg-3 hover:text-danger"
                onClick={() => setGone(s)}
              >
                ×
              </button>
            )}
          </li>
        ))}
        {shown.length ? null : <li className="text-[13px] text-fg-3">{words.empty}</li>}
      </ul>
      {ro ? null : gone ? (
        <div>
          <p className="border-t border-border px-5 pt-4 text-[13px]">
            Take <strong>{gone}</strong> off this list?{' '}
            <button type="button" className="text-accent hover:underline" onClick={() => setGone(null)}>
              Keep it
            </button>
          </p>
          <SaveBar
            key={gone}
            label="Take it off"
            pending={pending}
            onSave={(reason) =>
              run(
                () => websiteAction({ action: 'forget', website: gone, reason }),
                `${gone} is off the list.`,
                () => setGone(null),
              )
            }
          />
        </div>
      ) : (
        <div>
          <div className="border-t border-border px-5 py-4">
            <input
              className={`${input} max-w-md`}
              value={text}
              maxLength={300}
              aria-label={`Add: ${words.title}`}
              placeholder="example.com"
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <SaveBar
            label={words.add}
            changed={Boolean(text.trim())}
            problem={text.trim() && !site.success ? 'Use a website name like example.com' : null}
            pending={pending}
            onSave={(reason, clear) =>
              run(
                () => websiteAction({ action: kind, website: text, reason }),
                `${site.data} is on the list.`,
                () => {
                  setText('');
                  clear();
                },
              )
            }
          />
        </div>
      )}
    </Card>
  );
}

export function RecordActions({
  record: x,
  canDecide,
  canManage,
}: {
  record: ConnectLinkRecord;
  canDecide: boolean;
  canManage: boolean;
}) {
  const [full, setFull] = useState<ConnectLinkRecord | null>(null);
  const [whole, setWhole] = useState(false);
  const [loading, start] = useTransition();
  const look = () =>
    start(async () => {
      const r = await openLinkAction(x.id);
      if (r.ok) setFull(r.record);
      else toast.error(r.error);
    });
  const deciding = canDecide && (x.can.confirm || x.can.release);
  return (
    <div className="grid gap-2">
      {full ? (
        <div className="grid gap-1.5 rounded-xl border border-border bg-surface-2 px-4 py-3 text-[12.5px] text-fg-2">
          {/* Text only: nobody opens a dangerous address from here by accident. */}
          <p>
            Full address (don’t open it): <code className="break-all select-all">{full.address}</code>
          </p>
          {full.messageRef ? <p>Message number: {full.messageRef}</p> : null}
          {full.history.map((h, i) => (
            <p key={i}>
              {fmtDate(h.at)} · {h.by} · {h.action}
              {h.note ? `: ${h.note}` : ''}
            </p>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {full ? null : (
          <button type="button" className={btn.secondary} disabled={loading} onClick={look}>
            {loading ? 'Opening…' : 'Look at it'}
          </button>
        )}
        {deciding && x.can.confirm ? (
          <AskReason
            label="It is dangerous"
            danger
            done="From now on this link is taken out everywhere."
            work={(reason) => decideLinkAction(x.id, { action: 'confirm', reason }, whole ? x.website : null)}
          />
        ) : null}
        {deciding && x.can.release ? (
          <AskReason
            label="It is safe"
            done="Released. The link can be sent again."
            work={(reason) => decideLinkAction(x.id, { action: 'release', reason }, whole ? x.website : null)}
          />
        ) : null}
        {deciding && canManage && x.website ? (
          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
            <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
            Decide for the whole website {x.website}
          </label>
        ) : null}
      </div>
    </div>
  );
}

'use client';

import { FEATURE_HELP } from '@/lib/feature-help';
import { useContext, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { MailQuestion } from 'lucide-react';
import {
  CONNECT_INVITE_BATCH,
  CONNECT_INVITE_GAP_DAYS,
  CONNECT_INVITE_MAX,
  type ConnectInviteResult,
  type ConnectInviteSkip,
} from '@madp/contracts';
import { Card, CardHeader, btn, fmt, input, pill } from '@/components/ui';
import { CountryPicks, type CountryOption } from '../parents/country-picks';
import { Picks } from '../parents/parent-ask';
import { inviteParents } from './invite-actions';
import { invitesHref, type InviteFilter } from './invites-href';

const SKIP: Record<ConnectInviteSkip, string> = {
  answered: 'answered already',
  limit: `asked ${CONNECT_INVITE_MAX} times already`,
  too_soon: `asked less than ${CONNECT_INVITE_GAP_DAYS} days ago`,
  closed: 'SampConnect is not open to the teen',
  no_permission: 'no active permission on the panel',
  no_parent: 'the panel has no address for the parent',
  unknown: 'not known to the panel',
  failed: 'the panel’s mail server did not take it',
  opted_out: 'opted out of e-mails',
  demo: 'DEMO parent, never e-mailed',
  sending_off: 'e-mail sending is off in Sending control',
  panel_old: 'the panel needs its new version, then Check contract',
  panel_error: 'the panel did not answer',
};
const MAX_TICKS = 1000;

export function InviteCountries({ filter, options }: { filter: InviteFilter; options: CountryOption[] }) {
  const router = useRouter();
  return (
    <CountryPicks
      label="Show only a country"
      value={filter.countries}
      options={options}
      onChange={(countries) => router.push(invitesHref({ ...filter, countries }), { scroll: false })}
    />
  );
}

/** Check who can be asked, read the mail, write a reason, send. */
export function InviteBox({
  canSend,
  filter,
  countries,
  panels,
}: {
  canSend: boolean;
  filter: InviteFilter;
  countries: CountryOption[];
  panels: { code: string; name: string }[];
}) {
  const { ids, set } = useContext(Picks);
  const to = ids.length
    ? { ids }
    : {
        ...(filter.panel ? { panel: filter.panel } : {}),
        ...(filter.countries.length ? { countries: filter.countries } : {}),
        ...(filter.asked ? { state: filter.asked } : {}),
      };
  const key = JSON.stringify(to);
  const who = ids.length
    ? `${fmt(ids.length)} ticked`
    : [
        filter.panel
          ? `Parents of ${panels.find((p) => p.code === filter.panel)?.name ?? filter.panel}`
          : 'Every parent in the list',
        filter.countries.length
          ? `in ${filter.countries.map((c) => countries.find((x) => x.code === c)?.name ?? c.toUpperCase()).join(', ')}`
          : '',
        filter.asked === 'waiting' ? 'asked before' : filter.asked ? 'not asked yet' : '',
      ]
        .filter(Boolean)
        .join(' ');
  // A plan counts for the people it was made for, and is gone once others are picked.
  const [made, setMade] = useState<{ key: string; plan: ConnectInviteResult } | null>(null);
  const plan = made && (made.key === key || !made.plan.dryRun) ? made.plan : null;
  const [shown, setShown] = useState('');
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const sample = plan?.samples.find((s) => s.panel === shown) ?? null;
  const skipped = Object.entries(plan?.skipped ?? {}) as [ConnectInviteSkip, number][];
  const now = plan ? Math.min(plan.asked, CONNECT_INVITE_BATCH) : 0;
  return (
    <Card>
      <CardHeader
        title="Invite parents to SampConnect"
        info={FEATURE_HELP.connectInvite}
        hint={`Tick parents below, or use the filters. Their panel sends the mail. Its page asks two separate things: may my teen use SampConnect, and do I want to join too. At most ${CONNECT_INVITE_MAX} mails, ${CONNECT_INVITE_GAP_DAYS} days apart, and never again after an answer.`}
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
        {canSend ? (
          <div>
            <button
              className={btn.primary}
              disabled={pending || ids.length > MAX_TICKS}
              onClick={() =>
                start(async () => {
                  const r = await inviteParents(to, true);
                  if (!r.ok) return void toast.error(r.error);
                  setMade({ key, plan: r.data });
                })
              }
            >
              <MailQuestion className="size-4" aria-hidden /> Check who can be asked
            </button>
          </div>
        ) : null}
        {ids.length > MAX_TICKS ? (
          <p className="text-[12.5px] text-warn">
            At most {fmt(MAX_TICKS)} ticked parents at once. Use the filters for more.
          </p>
        ) : null}
        {plan ? (
          <div className="rise grid gap-3 rounded-2xl border border-border bg-surface-2/50 p-4">
            <p className="text-[14px]">
              <b className="num text-[22px] text-accent">{fmt(plan.asked)}</b>{' '}
              {plan.dryRun ? 'can be asked now' : plan.asked === 1 ? 'mail was sent' : 'mails were sent'}
              {plan.left ? (
                <span className="text-fg-3">
                  {' '}
                  · {fmt(plan.left)} {plan.dryRun ? 'not checked yet' : 'left: check and send once more'}
                </span>
              ) : null}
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
            {plan.samples.length ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-fg-3">
                  See the mail
                  {plan.samples.map((s) => (
                    <button
                      key={s.panel}
                      className={pill(s.panel === shown)}
                      aria-pressed={s.panel === shown}
                      onClick={() => setShown(s.panel === shown ? '' : s.panel)}
                    >
                      {s.panel.toUpperCase()}
                    </button>
                  ))}
                </div>
                {sample ? (
                  <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                    <p className="border-b border-border px-4 py-2 text-[13px] font-semibold break-words">
                      {sample.subject}
                    </p>
                    <iframe
                      title="The mail to parents, with made-up names"
                      sandbox=""
                      srcDoc={sample.html}
                      className="h-[30rem] w-full border-0 bg-white"
                    />
                  </div>
                ) : null}
              </div>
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
                      const r = await inviteParents({ ...to, reason: reason.trim() }, false);
                      if (!r.ok) return void toast.error(r.error);
                      setMade({ key, plan: r.data });
                      setReason('');
                      set(() => []);
                      toast.success(`${fmt(r.data.asked)} ${r.data.asked === 1 ? 'mail' : 'mails'} sent`);
                    })
                  }
                >
                  Send to {fmt(now)}
                </button>
                {plan.asked > now ? (
                  <span className="text-[12px] text-fg-3">At most {fmt(now)} per press.</span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

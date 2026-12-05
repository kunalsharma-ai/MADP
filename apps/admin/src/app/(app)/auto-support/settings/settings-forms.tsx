'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Clock, KeyRound, Lightbulb, Mail, MessageSquareText, PenLine } from 'lucide-react';
import { Badge, Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { useSupportCall } from '../use-call';

export interface SettingsData {
  effective: {
    slaHours: Record<string, number>;
    hcpSlaHours: number;
    businessHours: { days: number[]; start: string; end: string; label: string };
    holidays: string[];
    replyDelaySeconds: number;
    autoCloseHours: number;
    reopenDays: number;
    ticketsPerMemberPerDay: number;
    lockMinutes: number;
    alertEmails: string[];
    panels: Record<
      string,
      {
        signature: string;
        redeemLink: string | null;
        profileLink: string | null;
        privacyLink: string | null;
        mailFrom: string | null;
        replyDomain: string | null;
      }
    >;
  };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    enabled: boolean;
    passwordSet: boolean;
  } | null;
  imap: Record<
    string,
    {
      host: string;
      port: number;
      secure: boolean;
      user: string;
      enabled: boolean;
      passwordSet: boolean;
    } | null
  >;
  intakeKeys: Record<string, { set: boolean; createdAt: string | null }>;
  /** Each panel's help desk link over the panel token (contract 1.8.0), as MADP last checked it. */
  links?: Record<string, LinkStatus | null>;
  madpUrl?: string;
  outbox: Record<string, number>;
}

export interface LinkStatus {
  state: 'linked' | 'not_offered' | 'demo' | 'error';
  madpUrl: string | null;
  keyLast4: string | null;
  linkedAt: string | null;
  checkedAt: string;
  detail: string | null;
}

/** One panel's help desk link in plain words. */
function LinkBadge({ s }: { s: LinkStatus | null | undefined }) {
  if (!s) return <Badge tone="neutral">Not checked yet</Badge>;
  if (s.state === 'linked')
    return <Badge tone="teal">Connected through the panel token · key …{s.keyLast4}</Badge>;
  if (s.state === 'not_offered') return <Badge tone="warn">Waiting for the panel&apos;s new image</Badge>;
  if (s.state === 'demo') return <Badge tone="demo">DEMO panel: nothing sent</Badge>;
  return <Badge tone="danger">Not connected</Badge>;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsForms({
  data,
  readyReplies,
  suggestions,
  panels,
}: {
  data: SettingsData;
  readyReplies: {
    id: string;
    title: string;
    body: string;
    panel: string;
    language: string;
    intentCode: string;
    active: boolean;
    uses: number;
  }[];
  suggestions: {
    id: string;
    ticketId: number;
    panel: string;
    intentCode: string;
    keywords: string[];
    subject: string;
    body: string;
    note: string;
    createdAt: string;
  }[];
  panels: { code: string; name: string }[];
}) {
  const { pending, run } = useSupportCall();
  const e = data.effective;
  const [g, setG] = useState({
    sla: e.slaHours,
    hcp: e.hcpSlaHours,
    days: e.businessHours.days,
    start: e.businessHours.start,
    end: e.businessHours.end,
    label: e.businessHours.label,
    holidays: e.holidays.join(', '),
    delay: e.replyDelaySeconds,
    autoClose: e.autoCloseHours,
    reopen: e.reopenDays,
    perDay: e.ticketsPerMemberPerDay,
    lock: e.lockMinutes,
    alerts: e.alertEmails.join(', '),
  });
  const [pp, setPp] = useState(e.panels);
  const [reason, setReason] = useState('');
  const [smtp, setSmtp] = useState({
    host: data.smtp?.host ?? '',
    port: data.smtp?.port ?? 587,
    secure: data.smtp?.secure ?? false,
    user: data.smtp?.user ?? '',
    password: '',
    enabled: data.smtp?.enabled ?? false,
  });
  const [newKey, setNewKey] = useState<{ panel: string; key: string } | null>(null);
  const [rr, setRr] = useState({ title: '', body: '', panel: '', intentCode: '' });
  const ok = reason.trim().length >= 3;
  const saveGeneral = () =>
    run(
      'PUT',
      '/support/config/settings',
      {
        slaHours: g.sla,
        hcpSlaHours: g.hcp,
        businessHours: { days: g.days, start: g.start, end: g.end, label: g.label },
        holidays: g.holidays
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        replyDelaySeconds: g.delay,
        autoCloseHours: g.autoClose,
        reopenDays: g.reopen,
        ticketsPerMemberPerDay: g.perDay,
        lockMinutes: g.lock,
        alertEmails: g.alerts
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        panels: Object.fromEntries(
          Object.entries(pp).map(([k, v]) => [
            k,
            {
              signature: v.signature,
              redeemLink: v.redeemLink ?? '',
              profileLink: v.profileLink ?? '',
              privacyLink: v.privacyLink ?? '',
              mailFrom: v.mailFrom ?? '',
              replyDomain: v.replyDomain ?? '',
            },
          ]),
        ),
        reason,
      },
      { ok: 'Settings saved' },
    );
  const n = (v: string) => Number(v) || 0;
  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3 px-5 py-4">
          <label className="min-w-[260px] flex-1 text-[12px] text-fg-3">
            Reason for the change (kept in the history)
            <input
              className={input}
              value={reason}
              onChange={(ev) => setReason(ev.target.value)}
              maxLength={255}
            />
          </label>
        </div>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Clock className="size-4 text-accent" aria-hidden /> Reply times and working hours
              </span>
            }
            hint="Promised reply time by priority (working hours, IST). Healthcare professionals get the shorter of the two."
          />
          <div className="grid gap-3 px-5 py-4 text-[13px]">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {['1', '2', '3', '4', '5'].map((p) => (
                <label key={p} className="text-[12px] text-fg-3">
                  P{p} (h)
                  <input
                    className={input}
                    type="number"
                    min={1}
                    value={g.sla[p] ?? 24}
                    onChange={(ev) => setG({ ...g, sla: { ...g.sla, [p]: n(ev.target.value) } })}
                  />
                </label>
              ))}
              <label className="text-[12px] text-fg-3">
                HCP (h)
                <input
                  className={input}
                  type="number"
                  min={1}
                  value={g.hcp}
                  onChange={(ev) => setG({ ...g, hcp: n(ev.target.value) })}
                />
              </label>
            </div>
            <fieldset className="flex flex-wrap gap-2 text-[12px]">
              <legend className="mb-1 font-semibold">Working days</legend>
              {DAYS.map((d, i) => (
                <label key={d} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={g.days.includes(i)}
                    onChange={(ev) =>
                      setG({
                        ...g,
                        days: ev.target.checked ? [...g.days, i].sort() : g.days.filter((x) => x !== i),
                      })
                    }
                  />{' '}
                  {d}
                </label>
              ))}
            </fieldset>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[12px] text-fg-3">
                From
                <input
                  className={input}
                  type="time"
                  value={g.start}
                  onChange={(ev) => setG({ ...g, start: ev.target.value })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                To
                <input
                  className={input}
                  type="time"
                  value={g.end}
                  onChange={(ev) => setG({ ...g, end: ev.target.value })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Shown to members as
                <input
                  className={input}
                  value={g.label}
                  onChange={(ev) => setG({ ...g, label: ev.target.value })}
                />
              </label>
            </div>
            <label className="text-[12px] text-fg-3">
              Holidays (YYYY-MM-DD, comma separated)
              <input
                className={input}
                value={g.holidays}
                onChange={(ev) => setG({ ...g, holidays: ev.target.value })}
                placeholder="2026-12-25, 2027-01-26"
              />
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="text-[12px] text-fg-3">
                Reply after (s)
                <input
                  className={input}
                  type="number"
                  min={0}
                  max={180}
                  value={g.delay}
                  onChange={(ev) => setG({ ...g, delay: n(ev.target.value) })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Auto-close (h)
                <input
                  className={input}
                  type="number"
                  min={24}
                  value={g.autoClose}
                  onChange={(ev) => setG({ ...g, autoClose: n(ev.target.value) })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Reopen within (days)
                <input
                  className={input}
                  type="number"
                  min={1}
                  value={g.reopen}
                  onChange={(ev) => setG({ ...g, reopen: n(ev.target.value) })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Tickets / member / day
                <input
                  className={input}
                  type="number"
                  min={1}
                  value={g.perDay}
                  onChange={(ev) => setG({ ...g, perDay: n(ev.target.value) })}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Agent lock (min)
                <input
                  className={input}
                  type="number"
                  min={1}
                  value={g.lock}
                  onChange={(ev) => setG({ ...g, lock: n(ev.target.value) })}
                />
              </label>
            </div>
            <label className="text-[12px] text-fg-3">
              Alerts and the weekly report go to (comma separated)
              <input
                className={input}
                value={g.alerts}
                onChange={(ev) => setG({ ...g, alerts: ev.target.value })}
              />
            </label>
          </div>
        </Card>
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <PenLine className="size-4 text-accent" aria-hidden /> Each panel
              </span>
            }
            hint="Signature and links used in replies. Empty links fall back to the brand's site."
          />
          <div className="grid gap-4 px-5 py-4 text-[13px]">
            {panels.map((p) => {
              const v = pp[p.code] ?? {
                signature: '',
                redeemLink: '',
                profileLink: '',
                privacyLink: '',
                mailFrom: '',
                replyDomain: '',
              };
              const set = (k: string, val: string) => setPp({ ...pp, [p.code]: { ...v, [k]: val } });
              return (
                <fieldset
                  key={p.code}
                  className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2"
                >
                  <legend className="px-1 text-[12px] font-semibold">{p.name}</legend>
                  <label className="text-[12px] text-fg-3">
                    Signature
                    <input
                      className={input}
                      value={v.signature}
                      onChange={(ev) => set('signature', ev.target.value)}
                    />
                  </label>
                  <label className="text-[12px] text-fg-3">
                    E-mail from
                    <input
                      className={input}
                      value={v.mailFrom ?? ''}
                      onChange={(ev) => set('mailFrom', ev.target.value)}
                      placeholder="Team Support <support@…>"
                    />
                  </label>
                  <label className="text-[12px] text-fg-3">
                    Redeem page
                    <input
                      className={input}
                      value={v.redeemLink ?? ''}
                      onChange={(ev) => set('redeemLink', ev.target.value)}
                    />
                  </label>
                  <label className="text-[12px] text-fg-3">
                    Profile page
                    <input
                      className={input}
                      value={v.profileLink ?? ''}
                      onChange={(ev) => set('profileLink', ev.target.value)}
                    />
                  </label>
                  <label className="text-[12px] text-fg-3">
                    Privacy page
                    <input
                      className={input}
                      value={v.privacyLink ?? ''}
                      onChange={(ev) => set('privacyLink', ev.target.value)}
                    />
                  </label>
                  <label className="text-[12px] text-fg-3">
                    Reply-by-e-mail domain
                    <input
                      className={input}
                      value={v.replyDomain ?? ''}
                      onChange={(ev) => set('replyDomain', ev.target.value)}
                      placeholder="optional"
                    />
                  </label>
                </fieldset>
              );
            })}
            <button className={btn.primary} disabled={pending || !ok} onClick={saveGeneral}>
              Save settings
            </button>
          </div>
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Mail className="size-4 text-accent" aria-hidden /> E-mail (SMTP) — Super Admin
              </span>
            }
            hint={`Sending is ${data.smtp?.enabled ? 'ON' : 'OFF'}. Waiting: ${data.outbox.PENDING ?? 0} · held while off: ${data.outbox.HELD ?? 0} · sent: ${data.outbox.SENT ?? 0} · failed: ${(data.outbox.FAILED ?? 0) + (data.outbox.FAILED_ALERTED ?? 0)}.`}
          />
          <div className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-2">
            <label className="text-[12px] text-fg-3">
              Server
              <input
                className={input}
                value={smtp.host}
                onChange={(ev) => setSmtp({ ...smtp, host: ev.target.value })}
                placeholder="smtp.company.com"
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Port
              <input
                className={input}
                type="number"
                value={smtp.port}
                onChange={(ev) => setSmtp({ ...smtp, port: n(ev.target.value) })}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              User
              <input
                className={input}
                value={smtp.user}
                onChange={(ev) => setSmtp({ ...smtp, user: ev.target.value })}
                autoComplete="off"
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Password {data.smtp?.passwordSet ? <Badge tone="teal">saved</Badge> : null}
              <input
                className={input}
                type="password"
                value={smtp.password}
                onChange={(ev) => setSmtp({ ...smtp, password: ev.target.value })}
                placeholder={data.smtp?.passwordSet ? 'Leave empty to keep' : ''}
                autoComplete="new-password"
              />
            </label>
            <label className="flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={smtp.secure}
                onChange={(ev) => setSmtp({ ...smtp, secure: ev.target.checked })}
              />{' '}
              TLS from the start (port 465)
            </label>
            <label className="flex items-center gap-2 text-[12px] font-semibold">
              <input
                type="checkbox"
                checked={smtp.enabled}
                onChange={(ev) => setSmtp({ ...smtp, enabled: ev.target.checked })}
              />{' '}
              Send e-mail to members
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button
                className={btn.primary}
                disabled={pending || !ok}
                onClick={() =>
                  run(
                    'PUT',
                    '/support/config/smtp',
                    {
                      host: smtp.host,
                      port: smtp.port,
                      secure: smtp.secure,
                      user: smtp.user,
                      enabled: smtp.enabled,
                      reason,
                      ...(smtp.password ? { password: smtp.password } : {}),
                    },
                    { ok: 'E-mail settings saved', then: () => setSmtp({ ...smtp, password: '' }) },
                  )
                }
              >
                Save
              </button>
              <button
                className={btn.secondary}
                disabled={pending}
                onClick={() =>
                  run<{ ok: boolean; message: string }>(
                    'POST',
                    '/support/config/smtp/test',
                    {},
                    {
                      then: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
                      refresh: false,
                    },
                  )
                }
              >
                Test login
              </button>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <KeyRound className="size-4 text-accent" aria-hidden /> Panel help desk — Super Admin
              </span>
            }
            hint="One way for everything: MADP sends each panel its address and ticket key over the same panel token as Panel connections, and checks it every 5 minutes. Nothing to copy, nothing to put in the panel's .env."
          />
          <ul className="grid gap-3 px-5 py-4 text-[13px]">
            {panels.map((p) => {
              const s = data.links?.[p.code];
              return (
                <li key={p.code} className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-44 font-semibold">{p.name}</span>
                    <LinkBadge s={s} />
                    <span className="ml-auto flex gap-2">
                      <button
                        className={btn.secondary}
                        disabled={pending}
                        onClick={() =>
                          run<LinkStatus>(
                            'POST',
                            `/support/config/link/${p.code}`,
                            {},
                            {
                              then: (r) =>
                                r.state === 'linked'
                                  ? toast.success(`${p.name}: connected through the panel token`)
                                  : toast.error(r.detail ?? `${p.name}: not connected`),
                            },
                          )
                        }
                      >
                        Check now
                      </button>
                      <button
                        className={btn.secondary}
                        disabled={pending || !ok}
                        title="Makes a new ticket key and sends it to the panel at once. Write a reason first."
                        onClick={() =>
                          run<{ key: string | null; note: string }>(
                            'POST',
                            `/support/config/intake-key/${p.code}`,
                            { reason },
                            {
                              then: (r) => {
                                if (r.key) setNewKey({ panel: p.name, key: r.key });
                                else toast.success(r.note);
                              },
                            },
                          )
                        }
                      >
                        New key
                      </button>
                    </span>
                  </div>
                  {s && s.state !== 'linked' && s.detail ? (
                    <p className="pl-44 text-[12px] text-fg-3">{s.detail}</p>
                  ) : null}
                  {s?.checkedAt ? (
                    <p className="pl-44 text-[11.5px] text-fg-3">Last checked {fmtDate(s.checkedAt)}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {data.madpUrl ? (
            <p className="px-5 pb-3 text-[12px] text-fg-3">
              Panels send tickets to <code className="font-mono">{data.madpUrl}</code>.
            </p>
          ) : null}
          {newKey ? (
            <div className="mx-5 mb-4 rounded-xl border border-warn/40 bg-warn-soft p-3 text-[12.5px]">
              <p className="font-semibold">
                {newKey.panel} runs an older image, so this key could not be sent over the token. Copy it now,
                it is not shown again:
              </p>
              <code className="mt-1 block break-all rounded bg-surface px-2 py-1 font-mono text-[12px]">
                {newKey.key}
              </code>
              <p className="mt-1 text-fg-2">
                Better: deploy the panel&apos;s new image and press Check contract on Panel connections. MADP
                then sends the key itself.
              </p>
            </div>
          ) : null}
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <MessageSquareText className="size-4 text-accent" aria-hidden /> Ready replies
              </span>
            }
            hint="Agents insert these on a ticket. Placeholders are filled in."
          />
          <div className="grid gap-2 px-5 py-4 text-[13px]">
            <input
              className={input}
              value={rr.title}
              onChange={(ev) => setRr({ ...rr, title: ev.target.value })}
              placeholder="Title"
            />
            <textarea
              className={`${input} min-h-24`}
              value={rr.body}
              onChange={(ev) => setRr({ ...rr, body: ev.target.value })}
              placeholder="Hi {{member_first_name}}, …"
            />
            <div className="flex gap-2">
              <select
                className={input}
                value={rr.panel}
                onChange={(ev) => setRr({ ...rr, panel: ev.target.value })}
                aria-label="Panel"
              >
                <option value="">Every panel</option>
                {panels.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                className={btn.primary}
                disabled={pending || rr.title.length < 2 || rr.body.length < 5}
                onClick={() =>
                  run(
                    'POST',
                    '/support/config/ready-replies',
                    { ...rr, language: 'en', active: true },
                    {
                      ok: 'Ready reply added',
                      then: () => setRr({ title: '', body: '', panel: '', intentCode: '' }),
                    },
                  )
                }
              >
                Add
              </button>
            </div>
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {readyReplies.map((r) => (
              <li key={r.id} className="px-5 py-2 text-[12.5px]">
                <p className="font-semibold">
                  {r.title}{' '}
                  <span className="text-[11px] font-normal text-fg-3">
                    {r.panel ? r.panel.toUpperCase() : 'all panels'} · used {r.uses}×
                  </span>
                </p>
                <p className="line-clamp-2 text-fg-2">{r.body}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Lightbulb className="size-4 text-warn" aria-hidden /> Suggestions from agents
              </span>
            }
            hint="“Turn into rule”: approving adds the keywords and saves the reply as a ready reply. You can't approve your own."
          />
          <ul className="divide-y divide-border">
            {suggestions.length === 0 ? (
              <li className="px-5 py-4 text-[13px] text-fg-3">Nothing waiting.</li>
            ) : null}
            {suggestions.map((s) => (
              <li key={s.id} className="grid gap-1 px-5 py-3 text-[12.5px]">
                <p>
                  <strong>{s.intentCode}</strong> · {s.panel.toUpperCase()} · {fmtDate(s.createdAt)}
                </p>
                {s.keywords.length ? <p>Keywords: {s.keywords.join(', ')}</p> : null}
                {s.body ? <p className="line-clamp-3 whitespace-pre-wrap text-fg-2">{s.body}</p> : null}
                <div className="flex gap-2">
                  <button
                    className={btn.secondary}
                    disabled={pending}
                    onClick={() =>
                      run(
                        'POST',
                        `/support/config/suggestions/${s.id}/decide`,
                        { approve: true, note: '' },
                        { ok: 'Approved' },
                      )
                    }
                  >
                    Approve
                  </button>
                  <button
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() =>
                      run(
                        'POST',
                        `/support/config/suggestions/${s.id}/decide`,
                        { approve: false, note: '' },
                        { ok: 'Rejected' },
                      )
                    }
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

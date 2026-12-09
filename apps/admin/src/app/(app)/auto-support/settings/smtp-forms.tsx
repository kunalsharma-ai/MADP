'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Mail, Send, Server } from 'lucide-react';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { useSupportCall } from '../use-call';

export interface SmtpSaved {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  enabled: boolean;
  passwordSet: boolean;
}

type Uses = 'own' | 'shared' | 'none';

/** The server fields, Save and Test login: for the shared server (no panel) or one panel's own server. */
function SmtpFields({
  saved,
  panel,
  reason,
  switchLabel,
}: {
  saved: SmtpSaved | null;
  panel?: { code: string; name: string };
  reason: string;
  switchLabel: string;
}) {
  const { pending, run } = useSupportCall();
  const [f, setF] = useState({
    host: saved?.host ?? '',
    port: saved?.port ?? 465,
    secure: saved?.secure ?? true,
    user: saved?.user ?? '',
    password: '',
    enabled: saved?.enabled ?? false,
  });
  const ok = reason.trim().length >= 3;
  const q = panel ? `?panel=${panel.code}` : '';
  return (
    <div className="grid gap-2 text-[13px] sm:grid-cols-2">
      <label className="text-[12px] text-fg-3">
        Server
        <input
          className={input}
          value={f.host}
          onChange={(ev) => setF({ ...f, host: ev.target.value })}
          placeholder="mail.company.com"
        />
      </label>
      <label className="text-[12px] text-fg-3">
        Port
        <input
          className={input}
          type="number"
          value={f.port}
          onChange={(ev) => setF({ ...f, port: Number(ev.target.value) || 0 })}
        />
      </label>
      <label className="text-[12px] text-fg-3">
        User (the mailbox login)
        <input
          className={input}
          value={f.user}
          onChange={(ev) => setF({ ...f, user: ev.target.value })}
          autoComplete="off"
          placeholder={panel ? `support@… of ${panel.name}` : ''}
        />
      </label>
      <label className="text-[12px] text-fg-3">
        Password {saved?.passwordSet ? <Badge tone="teal">saved</Badge> : null}
        <input
          className={input}
          type="password"
          value={f.password}
          onChange={(ev) => setF({ ...f, password: ev.target.value })}
          placeholder={saved?.passwordSet ? 'Leave empty to keep' : ''}
          autoComplete="new-password"
        />
      </label>
      <label className="flex items-center gap-2 text-[12px]">
        <input
          type="checkbox"
          checked={f.secure}
          onChange={(ev) => setF({ ...f, secure: ev.target.checked })}
        />{' '}
        TLS from the start (port 465)
      </label>
      <label className="flex items-center gap-2 text-[12px] font-semibold">
        <input
          type="checkbox"
          checked={f.enabled}
          onChange={(ev) => setF({ ...f, enabled: ev.target.checked })}
        />{' '}
        {switchLabel}
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button
          className={btn.primary}
          disabled={pending || !ok || !f.host.trim()}
          title={ok ? undefined : 'Write a reason at the top of this page first'}
          onClick={() =>
            run(
              'PUT',
              '/support/config/smtp',
              {
                ...(panel ? { panel: panel.code } : {}),
                host: f.host,
                port: f.port,
                secure: f.secure,
                user: f.user,
                enabled: f.enabled,
                reason,
                ...(f.password ? { password: f.password } : {}),
              },
              {
                ok: panel ? `${panel.name}: mail server saved` : 'Shared mail server saved',
                then: () => setF({ ...f, password: '' }),
              },
            )
          }
        >
          Save
        </button>
        <button
          className={btn.secondary}
          disabled={pending || !saved}
          title="Logs in to the server. Sends nothing."
          onClick={() =>
            run<{ ok: boolean; message: string }>(
              'POST',
              `/support/config/smtp/test${q}`,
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
        {panel && saved ? (
          <button
            className={btn.ghost}
            disabled={pending || !ok}
            title="Removes this panel's own server: its mail goes through the shared server again"
            onClick={() =>
              run(
                'DELETE',
                `/support/config/smtp/${panel.code}?reason=${encodeURIComponent(reason)}`,
                undefined,
                {
                  ok: `${panel.name}: own server removed, the shared server is used again`,
                },
              )
            }
          >
            Remove own server
          </button>
        ) : null}
      </div>
    </div>
  );
}

function UsesBadge({ uses }: { uses: Uses | undefined }) {
  if (uses === 'own') return <Badge tone="teal">Sends through its own server</Badge>;
  if (uses === 'shared') return <Badge tone="warn">Uses the shared server</Badge>;
  return <Badge tone="neutral">Not sending (no server ready or switched off)</Badge>;
}

/** A test of the panel's branded support e-mail, to one address on Sending control's test list. */
function SupportMailTest({ panel }: { panel: { code: string; name: string } }) {
  const { pending, run } = useSupportCall();
  const [to, setTo] = useState('');
  const [kind, setKind] = useState<'reply' | 'resolved'>('reply');
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3 text-[12px]">
      <label className="grow text-fg-3">
        Test support mail to (must be on the test list in Engagement → Sending control)
        <input
          className={input}
          type="email"
          value={to}
          onChange={(ev) => setTo(ev.target.value)}
          placeholder="you@company.com"
        />
      </label>
      <label className="text-fg-3">
        Mail
        <select
          className={input}
          value={kind}
          onChange={(ev) => setKind(ev.target.value as 'reply' | 'resolved')}
        >
          <option value="reply">Team reply</option>
          <option value="resolved">Ticket solved</option>
        </select>
      </label>
      <button
        className={btn.secondary}
        disabled={pending || !to.includes('@')}
        onClick={() =>
          run<{ ok: boolean; status: string; error?: string }>(
            'POST',
            '/support/config/mail-test',
            { panel: panel.code, to, kind },
            {
              then: (r) =>
                r.ok
                  ? toast.success(`${panel.name}: test mail sent to ${to}`)
                  : toast.error(r.error ?? `Not sent (${r.status})`),
              refresh: false,
            },
          )
        }
      >
        <Send className="size-3.5" aria-hidden /> Send test
      </button>
    </div>
  );
}

/** The shared server: used by a panel that has no server of its own. */
export function SharedSmtpCard({
  saved,
  reason,
  outbox,
}: {
  saved: SmtpSaved | null;
  reason: string;
  outbox: Record<string, number>;
}) {
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Mail className="size-4 text-accent" aria-hidden /> Shared e-mail server (fallback) — Super Admin
          </span>
        }
        hint={`Used only by a panel without its own server below. Sending is ${saved?.enabled ? 'ON' : 'OFF'}. Waiting: ${outbox.PENDING ?? 0} · held while off: ${outbox.HELD ?? 0} · sent: ${outbox.SENT ?? 0} · failed: ${(outbox.FAILED ?? 0) + (outbox.FAILED_ALERTED ?? 0)}.`}
      />
      <div className="px-5 py-4">
        <SmtpFields
          saved={saved}
          reason={reason}
          switchLabel="Send e-mail to members (panels without their own server)"
        />
      </div>
    </Card>
  );
}

/**
 * Each panel's own mail server (Kunal, 9 Dec 2026): T2O, MFR and MHO each send from their own mailbox, so the mail
 * server accepts their From address. A panel with its own server never falls back to the shared one.
 */
export function PanelSmtpCard({
  panels,
  saved,
  uses,
  from,
  reason,
}: {
  panels: { code: string; name: string }[];
  saved: Record<string, SmtpSaved | null>;
  uses: Record<string, Uses>;
  from: Record<string, string | null>;
  reason: string;
}) {
  const [tab, setTab] = useState(panels[0]?.code ?? '');
  const p = panels.find((x) => x.code === tab);
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Server className="size-4 text-accent" aria-hidden /> E-mail server per panel — Super Admin
          </span>
        }
        hint="Each panel's support mails, alerts and Sending control mails go from its own mailbox. The password is kept encrypted and never shown. A panel with its own server never uses the shared one; while its switch is off, its mail waits."
      />
      <div className="flex flex-wrap gap-2 px-5 pt-4">
        {panels.map((x) => (
          <button
            key={x.code}
            className={x.code === tab ? btn.primary : btn.secondary}
            onClick={() => setTab(x.code)}
          >
            {x.name}
            <span className="ml-2 text-[11px] opacity-80">
              {uses[x.code] === 'own' ? '● own' : uses[x.code] === 'shared' ? '○ shared' : '○ off'}
            </span>
          </button>
        ))}
      </div>
      {p ? (
        <div key={p.code} className="grid gap-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <UsesBadge uses={uses[p.code]} />
            <span className="text-fg-3">
              From: <code className="font-mono">{from[p.code] ?? 'not set (Brands & settings)'}</code>
            </span>
          </div>
          <SmtpFields
            saved={saved[p.code] ?? null}
            panel={p}
            reason={reason}
            switchLabel={`Send e-mail to ${p.name} members`}
          />
          <SupportMailTest panel={p} />
        </div>
      ) : null}
    </Card>
  );
}

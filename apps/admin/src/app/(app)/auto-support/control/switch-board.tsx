'use client';

import { useState } from 'react';
import { Globe2, Megaphone, Pause, Power, ShieldCheck } from 'lucide-react';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { Toggle } from '@/components/toggle';
import { useSupportCall } from '../use-call';

export interface SwitchRow {
  scope: 'global' | 'panel' | 'intent';
  panel: string;
  intentCode: string;
  enabled: boolean;
  pausedUntil: string | null;
  ackWhenOff: boolean;
  requireApproval: boolean;
  incidentMessage: string | null;
  incidentUntil: string | null;
  on?: boolean;
}

const HOURS = [1, 2, 4, 8, 24];

/** The four switches of spec 15: global, per panel, per intent (and per ticket, on the ticket itself). */
export function SwitchBoard({
  rows,
  panels,
  intents,
}: {
  rows: SwitchRow[];
  panels: {
    code: string;
    name: string;
    sensitive: boolean;
    mode: 'demo' | 'live';
    offers: { status: boolean; actions: boolean };
  }[];
  intents: { code: string; name: string; category: string; panelScope: string[]; active: boolean }[];
}) {
  const { pending, run } = useSupportCall();
  const [reason, setReason] = useState('');
  const [incident, setIncident] = useState<Record<string, string>>({});
  const find = (scope: string, panel = '', intentCode = '') =>
    rows.find((r) => r.scope === scope && r.panel === panel && r.intentCode === intentCode);
  const on = (r?: SwitchRow) => !r || r.on !== false;
  const ok = reason.trim().length >= 3;
  const send = (path: string, body: Record<string, unknown>, msg: string) =>
    run('PUT', path, { reason, ...body }, { ok: msg });
  const global = find('global');
  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3 px-5 py-4">
          <label className="min-w-[260px] flex-1 text-[12px] text-fg-3">
            Reason for the change (kept in the history)
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Voucher supplier outage; agents answer for now"
              maxLength={255}
            />
          </label>
          {!ok ? <p className="text-[12px] text-warn">Write a reason first, then use a switch.</p> : null}
        </div>
      </Card>
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Globe2 className="size-4 text-accent" aria-hidden /> Everything
            </span>
          }
          hint="The master switch. Off: every new ticket gets a polite acknowledgement and waits for a person."
        />
        <div className="flex flex-wrap items-center gap-3 px-5 py-4 text-[13px]">
          <Toggle
            disabled={!ok || pending}
            on={on(global)}
            label={on(global) ? 'Turn automation off everywhere' : 'Turn automation on everywhere'}
            onClick={() =>
              ok &&
              send(
                '/support/config/switches',
                { scope: 'global', enabled: !on(global), pausedUntil: null },
                on(global) ? 'Automation is off everywhere' : 'Automation is on',
              )
            }
          />
          <span className="font-semibold">
            {on(global) ? 'Automatic answers on' : global?.pausedUntil ? 'Paused' : 'Off'}
          </span>
          {global?.pausedUntil && !on(global) ? (
            <Badge tone="warn">until {new Date(global.pausedUntil).toLocaleString('en-IN')}</Badge>
          ) : null}
          <span className="ml-auto inline-flex flex-wrap items-center gap-1">
            <Pause className="size-4 text-fg-3" aria-hidden />
            {HOURS.map((h) => (
              <button
                key={h}
                className={btn.ghost}
                disabled={!ok || pending}
                onClick={() =>
                  send(
                    '/support/config/switches',
                    { scope: 'global', pausedUntil: new Date(Date.now() + h * 3_600_000).toISOString() },
                    `Paused for ${h} h`,
                  )
                }
              >
                {h} h
              </button>
            ))}
          </span>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        {panels.map((p) => {
          const r = find('panel', p.code);
          return (
            <Card key={p.code}>
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <Power className="size-4 text-accent" aria-hidden /> {p.name}
                  </span>
                }
                hint={`${p.mode === 'demo' ? 'DEMO data' : 'Live'} · status API ${p.offers.status ? 'ready' : 'not offered yet'} · actions ${p.offers.actions ? 'ready' : 'not offered yet'}`}
              />
              <div className="grid gap-3 px-5 py-4 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Toggle
                    disabled={!ok || pending}
                    on={on(r)}
                    label={`${on(r) ? 'Turn off' : 'Turn on'} for ${p.name}`}
                    onClick={() =>
                      ok &&
                      send(
                        '/support/config/switches',
                        { scope: 'panel', panel: p.code, enabled: !on(r), pausedUntil: null },
                        `${p.name}: ${on(r) ? 'off' : 'on'}`,
                      )
                    }
                  />
                  <span className="font-semibold">{on(r) ? 'On' : r?.pausedUntil ? 'Paused' : 'Off'}</span>
                  {p.sensitive ? <Badge tone="danger">Special-category</Badge> : null}
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-fg-3" aria-hidden /> Approve every reply first
                  </span>
                  <Toggle
                    disabled={!ok || pending}
                    on={!!r?.requireApproval}
                    label="Approval mode"
                    onClick={() =>
                      ok &&
                      send(
                        '/support/config/switches',
                        { scope: 'panel', panel: p.code, requireApproval: !r?.requireApproval },
                        r?.requireApproval ? 'Approval mode off' : 'Approval mode on: replies wait as drafts',
                      )
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span>Acknowledge when off</span>
                  <Toggle
                    disabled={!ok || pending}
                    on={r?.ackWhenOff ?? true}
                    label="Acknowledgement when off"
                    onClick={() =>
                      ok &&
                      send(
                        '/support/config/switches',
                        { scope: 'panel', panel: p.code, ackWhenOff: !(r?.ackWhenOff ?? true) },
                        'Saved',
                      )
                    }
                  />
                </label>
                <div className="grid gap-1.5 border-t border-border pt-3">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                    <Megaphone className="size-4 text-warn" aria-hidden /> Incident message
                  </span>
                  {r?.incidentMessage ? (
                    <p className="rounded-lg bg-warn-soft px-2 py-1 text-[12px]">{r.incidentMessage}</p>
                  ) : null}
                  <textarea
                    className={`${input} min-h-16`}
                    value={incident[p.code] ?? ''}
                    onChange={(e) => setIncident({ ...incident, [p.code]: e.target.value })}
                    placeholder="Some vouchers are delayed today; they will arrive by tomorrow."
                    maxLength={1000}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={btn.secondary}
                      disabled={!ok || pending || !(incident[p.code] ?? '').trim()}
                      onClick={() =>
                        send(
                          '/support/config/switches',
                          {
                            scope: 'panel',
                            panel: p.code,
                            incidentMessage: incident[p.code],
                            incidentUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                          },
                          'Incident message on for 24 h',
                        )
                      }
                    >
                      Show for 24 h
                    </button>
                    {r?.incidentMessage ? (
                      <button
                        className={btn.ghost}
                        disabled={!ok || pending}
                        onClick={() =>
                          send(
                            '/support/config/switches',
                            { scope: 'panel', panel: p.code, incidentMessage: null, incidentUntil: null },
                            'Incident message removed',
                          )
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader
          title="Topics (intents)"
          hint="Turn one topic off on every panel, for example while a reward supplier has an outage. A Support Lead can do this."
        />
        <div className="grid gap-2 px-5 py-4 text-[13px] sm:grid-cols-2 xl:grid-cols-3">
          {intents.map((i) => {
            const r = find('intent', '', i.code);
            return (
              <div
                key={i.code}
                className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="font-mono text-[12px] text-fg-3">{i.code}</span>{' '}
                  <span className="font-medium">{i.name}</span>
                  <span className="block text-[11px] text-fg-3">
                    {i.panelScope.map((x) => x.toUpperCase()).join(' · ')}
                  </span>
                </span>
                <Toggle
                  disabled={!ok || pending}
                  on={on(r)}
                  label={`${on(r) ? 'Turn off' : 'Turn on'} ${i.code}`}
                  onClick={() =>
                    ok &&
                    send(
                      '/support/config/switches/intent',
                      { scope: 'intent', panel: '', intentCode: i.code, enabled: !on(r), pausedUntil: null },
                      `${i.code}: ${on(r) ? 'off' : 'on'}`,
                    )
                  }
                />
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

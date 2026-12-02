'use client';

import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { Badge, Card, CardHeader, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { useSupportCall } from '../use-call';
import { words } from '../shared';

export interface Limit {
  actionCode: string;
  panel: string;
  maxCount: number;
  windowHours: number;
  per: 'member' | 'ref';
  maxValue: number | null;
  dailyTotalValue: number | null;
  active: boolean;
  version: number;
}

export function LimitsEditor({
  rows,
  signoff,
}: {
  rows: Limit[];
  signoff: { by: string; at: string } | null;
}) {
  const { pending, run } = useSupportCall();
  const [edit, setEdit] = useState<Limit | null>(null);
  const [reason, setReason] = useState('');
  const [by, setBy] = useState('');
  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v))));
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <BadgeCheck className="size-4 text-teal" aria-hidden /> Finance sign-off
            </span>
          }
          hint={
            signoff
              ? `Signed off by ${signoff.by} on ${fmtDate(signoff.at)}. Any change to a limit clears it.`
              : 'Not signed off yet. Pack 6 of the spec: finance agrees the caps before launch.'
          }
        />
        <div className="flex flex-wrap items-end gap-2 px-5 py-4">
          <label className="w-56 text-[12px] text-fg-3">
            Signed off by (name)
            <input className={input} value={by} onChange={(e) => setBy(e.target.value)} />
          </label>
          <label className="min-w-[220px] flex-1 text-[12px] text-fg-3">
            Note
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Agreed in the finance review"
            />
          </label>
          <button
            className={btn.secondary}
            disabled={pending || by.trim().length < 2 || reason.trim().length < 3}
            onClick={() =>
              run('POST', '/support/config/limits/signoff', { by, reason }, { ok: 'Sign-off recorded' })
            }
          >
            Record sign-off
          </button>
        </div>
      </Card>
      <Card>
        <Table head={['Action', 'Panel', 'How often', 'Most at once', 'Daily total', 'State', '']}>
          {rows.map((r) => (
            <tr key={`${r.actionCode}:${r.panel}`}>
              <td className="px-5 py-2.5 font-medium">{words(r.actionCode)}</td>
              <td className="px-5 py-2.5 text-fg-2">{r.panel ? r.panel.toUpperCase() : 'Every panel'}</td>
              <td className="px-5 py-2.5 text-[12.5px]">
                {r.maxCount}× per {r.per === 'ref' ? 'survey or redemption' : 'member'} in{' '}
                {r.windowHours >= 48 ? `${Math.round(r.windowHours / 24)} days` : `${r.windowHours} h`}
              </td>
              <td className="num px-5 py-2.5">{r.maxValue == null ? '—' : fmt(r.maxValue)}</td>
              <td className="num px-5 py-2.5">{r.dailyTotalValue == null ? '—' : fmt(r.dailyTotalValue)}</td>
              <td className="px-5 py-2.5">
                {r.active ? <Badge tone="teal">On</Badge> : <Badge tone="warn">Off</Badge>}
              </td>
              <td className="px-5 py-2.5">
                <button className={btn.ghost} onClick={() => setEdit({ ...r })}>
                  Change
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit ? (
        <Card>
          <CardHeader
            title={`Change ${words(edit.actionCode)} (${edit.panel ? edit.panel.toUpperCase() : 'every panel'})`}
            hint="Super Admin only. Saved as a new version with your reason."
          />
          <div className="grid gap-3 px-5 py-4 text-[13px] sm:grid-cols-3 xl:grid-cols-6">
            <label className="text-[12px] text-fg-3">
              Times
              <input
                className={input}
                type="number"
                min={0}
                value={edit.maxCount}
                onChange={(e) => setEdit({ ...edit, maxCount: num(e.target.value) ?? 0 })}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Within (hours)
              <input
                className={input}
                type="number"
                min={1}
                value={edit.windowHours}
                onChange={(e) => setEdit({ ...edit, windowHours: num(e.target.value) ?? 1 })}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Per
              <select
                className={input}
                value={edit.per}
                onChange={(e) => setEdit({ ...edit, per: e.target.value as 'member' | 'ref' })}
              >
                <option value="member">member</option>
                <option value="ref">survey / redemption</option>
              </select>
            </label>
            <label className="text-[12px] text-fg-3">
              Most at once
              <input
                className={input}
                type="number"
                min={0}
                value={edit.maxValue ?? ''}
                onChange={(e) => setEdit({ ...edit, maxValue: num(e.target.value) })}
              />
            </label>
            <label className="text-[12px] text-fg-3">
              Daily total
              <input
                className={input}
                type="number"
                min={0}
                value={edit.dailyTotalValue ?? ''}
                onChange={(e) => setEdit({ ...edit, dailyTotalValue: num(e.target.value) })}
              />
            </label>
            <label className="flex items-end gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />{' '}
              Limit on
            </label>
            <label className="text-[12px] text-fg-3 sm:col-span-3 xl:col-span-4">
              Reason
              <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="flex items-end gap-2 sm:col-span-3 xl:col-span-2">
              <button
                className={btn.primary}
                disabled={pending || reason.trim().length < 3}
                onClick={() =>
                  run(
                    'PUT',
                    '/support/config/limits',
                    {
                      actionCode: edit.actionCode,
                      panel: edit.panel,
                      maxCount: edit.maxCount,
                      windowHours: edit.windowHours,
                      per: edit.per,
                      maxValue: edit.maxValue,
                      dailyTotalValue: edit.dailyTotalValue,
                      active: edit.active,
                      reason,
                    },
                    { ok: 'Limit saved; finance sign-off is needed again', then: () => setEdit(null) },
                  )
                }
              >
                Save
              </button>
              <button className={btn.ghost} onClick={() => setEdit(null)}>
                Close
              </button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

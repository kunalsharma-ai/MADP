'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, PlugZap } from 'lucide-react';
import { syncAlertsAction, type SyncAlerts } from '@/app/new-members-actions';
import { panelName, panelShort } from '@/lib/panel-names';
import { explain } from '@/lib/sync-errors';
import { BrandLogo } from './brand-logo';
import { usePanels } from './panels-context';
import { TopicInfo } from './screen-info';

const POLL_MS = 120_000;

function useSyncAlerts() {
  const [data, setData] = useState<SyncAlerts | null>(null);
  const load = useCallback(async () => setData(await syncAlertsAction()), []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);
  return data;
}

/**
 * A red plug in the header when a panel's last three syncs or imports all failed. Hidden while every panel syncs
 * fine, and for admins who cannot see connectors. Rule-based: three failures in a row.
 */
export function SyncAlert() {
  const panels = usePanels();
  const data = useSyncAlerts();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) =>
      box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  if (!data?.items.length) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${data.items.length} panel(s) failing to sync`}
        title="Panels failing to sync"
        className="relative grid size-9 place-items-center rounded-xl border border-[#ef4444]/50 bg-surface text-[#ef4444] shadow-soft transition hover:-translate-y-px"
      >
        <PlugZap className="bell-swing size-[18px]" aria-hidden />
        <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-br from-[#ef4444] to-[#b91c1c] px-1.5 text-[11px] font-bold text-white">
          {data.items.length}
        </span>
      </button>
      {open ? (
        <div
          id={id}
          role="dialog"
          aria-label="Panels failing to sync"
          className="pop-in fixed inset-x-4 top-16 z-40 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[22rem]"
        >
          <div className="flex items-center gap-2 bg-gradient-to-r from-[#ef4444] to-[#f97316] px-4 py-2.5 text-white">
            <PlugZap className="size-4" aria-hidden />
            <p className="text-[13px] font-bold">Sync is failing</p>
            <TopicInfo
              title="Sync failing alert"
              help={{
                why: 'When syncs keep failing, MADP’s counts and profiles slowly go out of date.',
                where:
                  'Shown when a panel’s last three saved syncs or imports all failed. Test runs do not count.',
                how: [
                  'Open Connectors & sync to see the reason and the fix.',
                  'It clears by itself after the next good sync.',
                ],
              }}
            />
          </div>
          <ul className="divide-y divide-border">
            {data.items.map((a) => (
              <li key={a.panel} className="flex gap-3 px-4 py-3">
                <BrandLogo panel={a.panel} label={panelShort(a.panel, panels)} size={28} />
                <div className="min-w-0 flex-1 text-[12.5px]">
                  <p className="font-semibold text-fg">
                    {panelName(a.panel, panels)}: failed {a.failedInARow} times in a row
                  </p>
                  <p className="text-fg-2">{explain(a.lastError)?.text ?? 'No reason was given.'}</p>
                </div>
              </li>
            ))}
          </ul>
          <Link
            href="/connectors"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1.5 border-t border-border px-4 py-2.5 text-[12px] font-semibold text-accent hover:bg-surface-2"
          >
            Open Connectors & sync <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** The same alert as a card, for the dashboard. */
export function SyncAlertCard() {
  const panels = usePanels();
  const data = useSyncAlerts();
  if (!data?.items.length) return null;
  return (
    <div className="rise mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-[13px] shadow-soft">
      <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#ef4444] to-[#f97316] text-white shadow-lift">
        <PlugZap className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-fg">
          {data.items.map((a) => panelShort(a.panel, panels)).join(', ')}{' '}
          {data.items.length === 1 ? 'is' : 'are'} not syncing
        </b>
        <span className="text-fg-2">
          {data.items
            .map(
              (a) =>
                `${panelShort(a.panel, panels)} failed ${a.failedInARow} times in a row: ${explain(a.lastError)?.text ?? 'no reason given'}`,
            )
            .join(' ')}
        </span>
      </span>
      <Link
        href="/connectors"
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold text-fg shadow-soft"
      >
        Fix it now <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import { Headset } from 'lucide-react';
import { handoffLabel, type SupportAlerts } from '@madp/contracts';
import { openNewMembersAction, supportAlertsAction } from '@/app/new-members-actions';
import { cn } from '@/lib/cn';
import { panelName, panelShort } from '@/lib/panel-names';
import { BrandLogo } from './brand-logo';
import { usePanels } from './panels-context';
import { TopicInfo } from './screen-info';

const POLL_MS = 120_000;
const fmtN = (n: number) => new Intl.NumberFormat('en-IN').format(n);
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/**
 * The headset next to the bell: support tickets that need a person, on every panel you may read tickets on. Counts
 * Support inbox tickets that automation handed over (Escalated or Reopened) and new tickets on each panel's Ticket
 * desk. Plays a short chime when the number goes up while the console is open. Hidden when you have no ticket access.
 */
export function SupportAlert() {
  const panels = usePanels();
  const router = useRouter();
  const [data, setData] = useState<SupportAlerts | null>(null);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const seen = useRef(-1);

  const load = useCallback(async () => {
    const d = await supportAlertsAction();
    setData(d);
    if (d && seen.current >= 0 && d.total > seen.current) {
      try {
        const ctx = new AudioContext();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.05, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.35);
      } catch {
        /* no sound allowed yet */
      }
    }
    if (d) seen.current = d.total;
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);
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

  if (!data || !data.panels.length) return null;
  const n = data.total;
  const go = (panel: string, href: string) =>
    start(async () => {
      await openNewMembersAction(panel);
      setOpen(false);
      router.push(href);
      router.refresh();
    });

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={n ? `${n} support tickets need a person` : 'Support tickets: nothing waiting'}
        title="Support tickets that need a person"
        className={cn(
          'relative grid size-9 place-items-center rounded-xl border bg-surface shadow-soft transition hover:-translate-y-px',
          n ? 'border-[var(--v2)]/50 text-[var(--v2-ink)]' : 'border-border text-fg-2 hover:text-fg',
        )}
      >
        <Headset className={cn('size-[18px]', n ? 'bell-swing' : '')} aria-hidden />
        {n ? (
          <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-br from-[var(--v2)] to-[var(--v2-ink)] px-1.5 text-[11px] font-bold text-white shadow-[0_4px_10px_-2px_rgba(139,92,246,0.7)]">
            {n > 99 ? '99+' : n}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          id={id}
          role="dialog"
          aria-label="Support tickets that need a person"
          className="pop-in fixed inset-x-4 top-16 z-40 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[24rem]"
        >
          <div className="flex items-center gap-2 bg-gradient-to-r from-[var(--v2)] to-[var(--v3)] px-4 py-2.5 text-white">
            <Headset className="size-4" aria-hidden />
            <p className="text-[13px] font-bold">Needs a person</p>
            <TopicInfo
              title="Support alert"
              help={{
                why: 'Automation answers what it can. Anything it cannot solve, or where the member asks for the team, must reach a person quickly.',
                where:
                  'Support inbox hand-overs (Escalated or Reopened) and new tickets on each panel’s Ticket desk, for every panel you may read tickets on. Numbers and categories only.',
                how: [
                  'Click a panel to open its Ticket desk on “Needs a person”.',
                  'Click a ticket number to open it and reply.',
                  'Checked every two minutes while the console is open.',
                ],
              }}
            />
          </div>
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {data.panels.map((p) => (
              <li key={p.panel} className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => go(p.panel, '/tickets?status=needs_person')}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <BrandLogo panel={p.panel} label={panelShort(p.panel, panels)} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-fg hover:underline">
                      {panelName(p.panel, panels)}
                    </span>
                    <span className="block text-[11px] text-fg-2">
                      <strong className={p.needsPerson ? 'text-[var(--v2-ink)]' : ''}>{fmtN(p.needsPerson)}</strong>{' '}
                      handed over by automation
                      {p.breached ? (
                        <span className="text-danger"> ({fmtN(p.breached)} late)</span>
                      ) : null} ·{' '}
                      <strong className={p.deskNew ? 'text-[var(--v2-ink)]' : ''}>
                        {p.deskNew === null ? '?' : fmtN(p.deskNew)}
                      </strong>{' '}
                      new on Ticket desk · {fmtN(p.newToday)} automated today
                    </span>
                  </span>
                </button>
                {p.latest.length ? (
                  <ul className="mt-2 grid gap-1 pl-10">
                    {p.latest.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => go(p.panel, `/auto-support/${t.id}`)}
                          className="w-full truncate text-left text-[11px] text-fg-2 hover:text-fg hover:underline"
                        >
                          <span className="font-mono font-semibold text-fg">{t.ticketNo}</span> · {t.category}{' '}
                          · {handoffLabel(t.handoffReason)} · {ago(t.updatedAt)}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

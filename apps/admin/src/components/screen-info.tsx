'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { HelpCircle, Info, Lightbulb, ListChecks, MapPin, X } from 'lucide-react';
import { NAV, locate } from './nav';
import { helpFor } from '@/lib/screen-help';

/** The "i" button beside every page title: what the screen is, why it exists, how to use it and where its data lives. */
export function ScreenInfo({ what }: { what?: ReactNode }) {
  const path = usePathname();
  const found = helpFor(path);
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  if (!found) return null;
  const { help, key } = found;
  const at = locate(
    NAV.flatMap((g) => g.items.map((i) => ({ group: g.label, ...i }))),
    key,
  );
  const menu = at && (at.item.href === key || at.tab?.href === key) ? at.item : null;
  const tab = menu && at?.tab && at.tab.label !== menu.label ? at.tab.label : null;
  return (
    <InfoPopover
      title={`About ${tab ?? menu?.label ?? 'this screen'}`}
      label="About this screen"
      help={help}
      what={what}
      where={
        menu ? (
          <>
            Menu: <strong>{menu.group}</strong> → <strong>{menu.label}</strong>
            {tab ? (
              <>
                {' '}
                → <strong>{tab}</strong>
              </>
            ) : null}
            .{' '}
          </>
        ) : null
      }
      open={open}
      setOpen={setOpen}
      boxRef={box}
      id={id}
    />
  );
}

export interface TopicHelp {
  /** One sentence on what it is. Leave it out where the title says it all. */
  what?: string;
  why: string;
  where: string;
  how: string[];
}

/**
 * A small "i" for one feature or setting inside a screen, with the same What / Why / How / Where card as the page's own
 * button. `align="right"` opens the card leftwards, for buttons near the right edge.
 */
export function TopicInfo({
  title,
  help,
  align = 'left',
  up,
}: {
  title: string;
  help: TopicHelp;
  align?: 'left' | 'right';
  /** Open above the button, e.g. in a bar at the bottom of the screen. */ up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  return (
    <InfoPopover
      title={title}
      label={`About ${title}`}
      help={help}
      open={open}
      setOpen={setOpen}
      boxRef={box}
      id={id}
      small
      align={align}
      up={up}
    />
  );
}

/** Widest the card gets, in px (w-[35rem]). */
const WIDE = 560;

function InfoPopover({
  title,
  label,
  help,
  what = help.what,
  where,
  open,
  setOpen,
  boxRef,
  id,
  small,
  align = 'left',
  up,
}: {
  title: string;
  label: string;
  help: TopicHelp;
  what?: ReactNode;
  where?: ReactNode;
  open: boolean;
  setOpen: (f: (o: boolean) => boolean) => void;
  boxRef: RefObject<HTMLDivElement | null>;
  id: string;
  small?: boolean;
  align?: 'left' | 'right';
  up?: boolean;
}) {
  // Slide the card sideways so it always fits on screen, phones included (16px gutter each side).
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    if (!open) return setShift(0);
    const b = boxRef.current?.getBoundingClientRect();
    if (!b) return;
    const W = window.innerWidth;
    const w = Math.min(WIDE, W - 32);
    const left = align === 'right' ? b.right - w : b.left;
    setShift(Math.max(16, Math.min(left, W - 16 - w)) - b.left);
  }, [open, align, boxRef]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(() => false);
    const onClick = (e: MouseEvent) =>
      boxRef.current && !boxRef.current.contains(e.target as Node) && setOpen(() => false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, setOpen, boxRef]);
  return (
    <div ref={boxRef} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        title="What, why, how and where"
        onClick={() => setOpen((o) => !o)}
        className={
          small
            ? 'group relative inline-grid size-5 place-items-center rounded-full bg-gradient-to-br from-[var(--v1)] via-[var(--v2)] to-[var(--v3)] text-white shadow-[0_4px_10px_-4px_rgba(168,85,247,0.8)] transition duration-200 hover:scale-110 hover:rotate-12'
            : 'group relative ml-2.5 inline-grid size-7 place-items-center rounded-full bg-gradient-to-br from-[var(--v1)] via-[var(--v2)] to-[var(--v3)] text-white shadow-[0_6px_16px_-6px_rgba(168,85,247,0.8)] transition duration-200 hover:scale-110 hover:rotate-12'
        }
      >
        {small ? null : (
          <span
            className="ping-soft absolute inset-0 rounded-full bg-[var(--v2)]"
            style={{ animationIterationCount: 3 }}
            aria-hidden
          />
        )}
        <Info className={small ? 'relative size-3' : 'relative size-4'} strokeWidth={2.5} aria-hidden />
      </button>
      {open ? (
        <div
          id={id}
          role="dialog"
          aria-label={label}
          style={{ left: shift }}
          className={`rise absolute ${up ? 'bottom-7' : small ? 'top-7' : 'top-9'} z-40 flex max-h-[min(36rem,75vh)] w-[min(35rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[22px] border border-border bg-surface text-left text-[13px] font-normal normal-case tracking-normal text-fg shadow-lift`}
        >
          <div className="relative flex shrink-0 items-center gap-3 overflow-hidden bg-gradient-to-r from-[var(--v1)] via-[var(--v2)] to-[var(--v3)] px-4 py-3.5 text-white">
            <span
              className="pointer-events-none absolute -right-6 -top-10 size-28 rounded-full bg-white/15"
              aria-hidden
            />
            <span
              className="relative grid size-9 shrink-0 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/40"
              aria-hidden
            >
              <Info className="size-5" />
            </span>
            <p className="relative min-w-0 text-[15px] font-semibold break-words">{title}</p>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(() => false)}
              className="relative ml-auto shrink-0 rounded-full p-2 text-white/90 hover:bg-white/20 hover:text-white"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="grid gap-3 overflow-y-auto overscroll-contain p-4 sm:grid-cols-2">
            {what ? (
              <Section icon={<HelpCircle className="size-4" aria-hidden />} tint="#8b5cf6" title="What">
                {what}
              </Section>
            ) : null}
            <Section
              icon={<Lightbulb className="size-4" aria-hidden />}
              tint="#f59e0b"
              title="Why"
              wide={!what}
            >
              {help.why}
            </Section>
            <Section icon={<ListChecks className="size-4" aria-hidden />} tint="#10b981" title="How" wide>
              <ol>
                {help.how.map((h, n) => (
                  <li key={h} className="relative flex gap-2.5 pb-2 last:pb-0">
                    {n < help.how.length - 1 ? (
                      <span
                        className="absolute bottom-0 left-[9px] top-5 w-0.5 rounded bg-[#10b981]/25"
                        aria-hidden
                      />
                    ) : null}
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#047857] text-[10.5px] font-bold text-white">
                      {n + 1}
                    </span>
                    <span className="min-w-0">{h}</span>
                  </li>
                ))}
              </ol>
            </Section>
            <Section icon={<MapPin className="size-4" aria-hidden />} tint="#0ea5e9" title="Where" wide>
              {where}
              {help.where}
            </Section>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Section({
  icon,
  tint,
  title,
  wide,
  children,
}: {
  icon: ReactNode;
  tint: string;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`min-w-0 rounded-2xl border p-3.5 ${wide ? 'sm:col-span-2' : ''}`}
      style={{
        background: `color-mix(in oklab, ${tint} 7%, var(--surface))`,
        borderColor: `color-mix(in oklab, ${tint} 28%, transparent)`,
      }}
    >
      <p className="mb-2 flex items-center gap-2 text-[13px] font-bold text-fg">
        <span
          className="grid size-7 shrink-0 place-items-center rounded-xl"
          style={{ background: `color-mix(in oklab, ${tint} 20%, transparent)`, color: tint }}
        >
          {icon}
        </span>
        {title}
      </p>
      <div className="leading-relaxed text-fg-2">{children}</div>
    </section>
  );
}

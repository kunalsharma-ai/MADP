'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

/**
 * A status badge that explains itself: hover it, tap it or move to it with the keyboard and a small card says why
 * the row has this status. The card is drawn on top of the page (not inside the table), so a scrolling table never
 * clips it, and it moves itself to stay on screen. Escape, a tap outside or scrolling closes it.
 */
export function StatusReason({
  badge,
  title,
  lines,
  error,
  tone = 'neutral',
}: {
  badge: ReactNode;
  title: string;
  lines?: (string | null | undefined)[];
  /** The mail server's (already safe) words, shown in a small code box. */
  error?: string | null;
  tone?: 'teal' | 'warn' | 'danger' | 'neutral';
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const id = useId();
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);

  const place = useCallback(() => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const w = Math.min(320, window.innerWidth - 16);
    const h = card.current?.offsetHeight ?? 140;
    const above = b.bottom + 8 + h > window.innerHeight && b.top - 8 - h > 0;
    const left = Math.min(Math.max(8, b.left + b.width / 2 - w / 2), window.innerWidth - w - 8);
    setPos({ top: above ? b.top - 8 - h : b.bottom + 8, left, above });
  }, []);

  const show = () => {
    if (hide.current) clearTimeout(hide.current);
    setOpen(true);
  };
  const later = () => {
    if (pinned) return;
    hide.current = setTimeout(() => setOpen(false), 120);
  };

  useEffect(() => {
    if (!open) return;
    place();
    const raf = requestAnimationFrame(place);
    const close = () => {
      setOpen(false);
      setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (close(), btn.current?.focus());
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !card.current?.contains(t)) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    window.addEventListener('resize', close);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open, place]);

  const ring =
    tone === 'danger'
      ? 'before:bg-danger'
      : tone === 'warn'
        ? 'before:bg-warn'
        : tone === 'teal'
          ? 'before:bg-teal'
          : 'before:bg-fg-3';

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        aria-label={`${title}. Why this status`}
        onMouseEnter={show}
        onMouseLeave={later}
        onFocus={show}
        onBlur={later}
        onClick={() => {
          if (open && pinned) {
            setOpen(false);
            setPinned(false);
          } else {
            setOpen(true);
            setPinned(true);
          }
        }}
        className="cursor-help rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="inline-flex items-center gap-1">
          {badge}
          <span
            aria-hidden
            className="grid size-4 place-items-center rounded-full bg-surface-2 text-[10px] font-bold text-fg-3"
          >
            ?
          </span>
        </span>
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={card}
              id={id}
              role="tooltip"
              onMouseEnter={show}
              onMouseLeave={later}
              style={{
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                width: 'min(320px, calc(100vw - 16px))',
              }}
              className={cn(
                'fixed z-[60] overflow-hidden rounded-xl border border-border bg-surface p-3 pl-4 text-left text-[12px] leading-relaxed text-fg-2 shadow-lift',
                "before:absolute before:inset-y-0 before:left-0 before:w-1 before:content-['']",
                ring,
              )}
            >
              <p className="text-[13px] font-semibold text-fg">{title}</p>
              {lines?.filter(Boolean).map((l, i) => (
                <p key={i} className="mt-1">
                  {l}
                </p>
              ))}
              {error ? (
                <p className="mt-2 break-words rounded-lg bg-surface-2 px-2 py-1.5 font-mono text-[11px] text-fg-3">
                  {error}
                </p>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

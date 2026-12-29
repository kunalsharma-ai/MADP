'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { btn } from '@/components/ui';

/** A tall panel from the right (the whole screen on a phone) with its buttons always in reach at the bottom. */
export function Drawer({
  title,
  hint,
  onClose,
  footer,
  children,
}: {
  title: string;
  hint?: ReactNode;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const flow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    box.current?.focus();
    return () => {
      document.documentElement.style.overflow = flow;
      before?.focus?.();
    };
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    const all = [
      ...(box.current?.querySelectorAll<HTMLElement>('a,button,input,select,textarea') ?? []),
    ].filter((x) => !x.hasAttribute('disabled') && x.offsetParent);
    const first = all[0];
    const last = all.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[70]" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-[rgba(15,23,42,0.45)]" onClick={onClose} aria-hidden />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal
        aria-label={title}
        className="drawer-in absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col bg-bg shadow-2xl outline-none"
      >
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold text-fg">{title}</h2>
            {hint ? <p className="text-[13px] text-fg-3">{hint}</p> : null}
          </div>
          <button type="button" className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        <footer className="border-t border-border bg-surface px-5 py-3">{footer}</footer>
      </div>
    </div>,
    document.body,
  );
}

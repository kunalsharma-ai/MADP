'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { btn } from '@/components/ui';

/** A small centred dialog over the page (Escape or the backdrop closes it). */
export function SmallModal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** For a longer form with two columns. */
  wide?: boolean | 'xl';
}) {
  const box = useRef<HTMLDivElement>(null);
  // Escape only reaches the dialog when the focus is inside it: at the start, and after a button in it went away.
  useEffect(() => {
    if (document.activeElement === document.body) box.current?.focus();
  });
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
  }, []);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={box}
      tabIndex={-1}
      className="fixed inset-0 z-[80] grid outline-none place-items-center p-4"
      role="dialog"
      aria-modal
      aria-label={title}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <button
        className="absolute inset-0"
        style={{ background: 'rgba(15,23,42,0.45)' }}
        aria-label="Close"
        onClick={onClose}
      />
      <div
        className={`pop-in relative max-h-[90vh] w-full ${wide === 'xl' ? 'max-w-6xl' : wide ? 'max-w-4xl' : 'max-w-lg'} overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-2xl`}
      >
        <div className="mb-3 flex items-start gap-2">
          <h2 className="flex-1 text-[16px] font-bold text-fg">{title}</h2>
          <button type="button" className={btn.ghost} onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

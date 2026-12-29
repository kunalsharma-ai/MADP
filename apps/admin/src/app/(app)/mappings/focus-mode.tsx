'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, PartyPopper, Target, X } from 'lucide-react';
import { btn } from '@/components/ui';
import { Confetti } from './confetti';
import { isOpen, type WbAttribute, type WbItem } from './model';
import { QuestionCard } from './question-card';

/**
 * "Today's work": one question at a time from the list on screen, with a progress bar. Keys: A approve, N needs info,
 * X can't map, S skip. On a phone, swipe left to skip and right to approve.
 */
export function FocusMode({
  items,
  attributes,
  panelName,
  onNew,
  onClose,
  goal,
}: {
  items: WbItem[];
  attributes: WbAttribute[];
  panelName: (code: string) => string;
  onNew: (item: WbItem) => void;
  onClose: () => void;
  goal: number;
}) {
  // The batch is fixed when focus mode opens; decided questions drop out as the list refreshes.
  const [batch] = useState(() =>
    items
      .filter((i) => isOpen(i.status))
      .slice(0, goal)
      .map((i) => i.id),
  );
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState(0);
  const [fire, setFire] = useState(0);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const left = batch.filter((id) => {
    const i = byId.get(id);
    return i && isOpen(i.status) && !skipped.includes(id);
  });
  const current = left[0] ? byId.get(left[0])! : null;
  const touch = useRef<number | null>(null);

  const decided = () => {
    const n = done + 1;
    setDone(n);
    if (n % 10 === 0 || left.length <= 1) setFire((f) => f + 1);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

  return createPortal(
    <div
      className="fixed inset-0 z-[60] overflow-y-auto p-4 sm:p-8"
      style={{
        background:
          'radial-gradient(ellipse at top, color-mix(in oklab, var(--accent) 14%, var(--bg)), var(--bg) 60%)',
      }}
      role="dialog"
      aria-modal
      aria-label="Focus mode"
    >
      <Confetti fire={fire} />
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-[#f59e0b] to-[var(--v3)] text-white shadow-lg">
            <Target className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-fg">Today&apos;s work</h2>
            <p className="text-[12.5px] text-fg-3">
              {done} done{skipped.length ? `, ${skipped.length} skipped` : ''}, {left.length} to go. Keys: A
              approve · N needs info · X can&apos;t map · S skip.
            </p>
          </div>
          <button className={btn.secondary} onClick={onClose}>
            <X className="size-4" aria-hidden /> Close
          </button>
        </div>
        <div className="mb-5 h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[var(--v1)] via-[var(--v2)] to-[var(--v3)] transition-all duration-500"
            style={{ width: `${batch.length ? ((batch.length - left.length) / batch.length) * 100 : 100}%` }}
          />
        </div>
        {current ? (
          <div
            onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              const start = touch.current;
              const end = e.changedTouches[0]?.clientX;
              touch.current = null;
              if (start == null || end == null) return;
              if (end - start > 90) press('a');
              else if (start - end > 90) press('s');
            }}
          >
            <QuestionCard
              key={current.id}
              item={current}
              attributes={attributes}
              panelName={panelName}
              onNew={onNew}
              keys
              onSkip={() => setSkipped((s) => [...s, current.id])}
              onDecided={decided}
            />
            <p className="mt-3 text-center text-[11.5px] text-fg-3 sm:hidden">
              Swipe right to approve, left to skip.
            </p>
          </div>
        ) : (
          <div className="pop-in rounded-3xl border border-border bg-surface p-10 text-center shadow-soft">
            <PartyPopper className="mx-auto size-12 text-[var(--v3)]" aria-hidden />
            <h3 className="mt-3 text-xl font-semibold text-fg">Batch finished!</h3>
            <p className="mt-1 text-[13px] text-fg-3">
              You decided {done} question{done === 1 ? '' : 's'}
              {skipped.length ? ` and skipped ${skipped.length}` : ''}. Great work.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {skipped.length ? (
                <button className={btn.secondary} onClick={() => setSkipped([])}>
                  <ChevronLeft className="size-4" aria-hidden /> Go back to the skipped ones
                </button>
              ) : null}
              <button className={btn.primary} onClick={onClose}>
                Back to the workbench
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

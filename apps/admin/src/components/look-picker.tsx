'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { toast } from 'sonner';
import type { Look } from '@madp/contracts';
import { saveLookAction } from '@/app/look-actions';
import { DEFAULT_LOOK, LOOKS, lookColors, lookVars } from '@/lib/look';
import { cn } from '@/lib/cn';
import { useEventTheme } from './event-theme';

const MODES = [
  { key: 'light', label: 'Light', Icon: Sun },
  { key: 'dark', label: 'Dark', Icon: Moon },
  { key: 'system', label: 'Same as my device', Icon: Monitor },
] as const;

function wear(look: Look) {
  const html = document.documentElement;
  const vars = lookVars(look);
  for (const v of ['--v1', '--v2', '--v3', '--v4']) {
    if (vars[v]) html.style.setProperty(v, vars[v]);
    else html.style.removeProperty(v);
  }
  if (look.theme === 'classic') delete html.dataset.look;
  else html.dataset.look = look.theme;
}

/** The header's Look button: light, dark or the device's choice, the ready colour themes, and a colour of your own. */
export function LookPicker({ saved }: { saved: Look | null }) {
  const { setTheme } = useTheme();
  const event = useEventTheme();
  const [look, setLook] = useState<Look>(saved ?? DEFAULT_LOOK);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const later = useRef<number | undefined>(undefined);

  // The account's look wins over what this browser remembers (another admin may have used it).
  useEffect(() => {
    if (!saved) return;
    setTheme(saved.mode);
    wear(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const pick = (part: Partial<Look>) => {
    const next = { ...look, ...part };
    setLook(next);
    setTheme(next.mode);
    wear(next);
    // Dragging in the colour box changes it many times a second; only where it stops is saved.
    window.clearTimeout(later.current);
    later.current = window.setTimeout(() => {
      void saveLookAction(next).then((r) => {
        if (r.error) toast.error(`Your look is on, but was not saved: ${r.error}`);
      });
    }, 500);
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Look: light, dark and colour themes"
        title="Look: light, dark and colour themes"
        className="rounded-md p-2 text-fg-3 hover:bg-surface-2 hover:text-fg"
      >
        <Palette className="size-4" aria-hidden />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Choose your look"
          className="rise fixed inset-x-3 top-[4.5rem] z-50 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-4 shadow-lift sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[21rem]"
        >
          <p className="text-[14px] font-semibold text-fg">Your look</p>
          <p className="text-[12px] text-fg-3">Only you see it. It is kept for your next sign-in.</p>
          {event.dressed || event.prefs.mode === 'off' ? (
            <div className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-[12px] text-fg-2">
              {event.dressed
                ? 'A special-day theme is on today and covers much of your colours.'
                : 'Special-day themes are off for you on this device.'}{' '}
              <button
                type="button"
                className="font-semibold text-accent underline underline-offset-2"
                onClick={() => event.setPrefs({ ...event.prefs, mode: event.dressed ? 'off' : 'all' })}
              >
                {event.dressed ? 'Show my colours instead' : 'Turn them on again'}
              </button>
            </div>
          ) : null}
          <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label="Light or dark">
            {MODES.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={look.mode === key}
                onClick={() => pick({ mode: key })}
                className={cn(
                  'grid justify-items-center gap-1 rounded-xl border px-1 py-2 text-[12px] font-medium leading-tight',
                  look.mode === key
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-fg-2 hover:bg-surface-2',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-1.5" role="group" aria-label="Colour theme">
            {LOOKS.map((l) => (
              <button
                key={l.key}
                type="button"
                aria-pressed={look.theme === l.key}
                onClick={() => pick({ theme: l.key })}
                className={cn(
                  'rounded-xl border p-1.5 text-left text-[12px] font-medium leading-tight',
                  look.theme === l.key ? 'border-accent text-accent' : 'border-border text-fg-2 hover:bg-surface-2',
                )}
              >
                <Swatch colors={l.colors} on={look.theme === l.key} />
                {l.name}
              </button>
            ))}
            <label
              className={cn(
                'relative cursor-pointer rounded-xl border p-1.5 text-[12px] font-medium leading-tight focus-within:ring-2 focus-within:ring-accent',
                look.theme === 'custom' ? 'border-accent text-accent' : 'border-border text-fg-2 hover:bg-surface-2',
              )}
            >
              <Swatch
                colors={
                  look.custom
                    ? lookColors({ theme: 'custom', custom: look.custom })
                    : ['#ef4444', '#eab308', '#22c55e', '#3b82f6']
                }
                on={look.theme === 'custom'}
              />
              My own colour
              <input
                type="color"
                aria-label="My own colour"
                value={look.custom ?? '#6366f1'}
                onChange={(e) => pick({ theme: 'custom', custom: e.target.value })}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Swatch({ colors, on }: { colors: readonly string[]; on: boolean }) {
  return (
    <span
      aria-hidden
      className="mb-1.5 grid h-9 place-items-center rounded-lg"
      style={{ backgroundImage: `linear-gradient(110deg, ${colors.join(', ')})` }}
    >
      {on ? <Check className="size-4 text-white drop-shadow" /> : null}
    </span>
  );
}

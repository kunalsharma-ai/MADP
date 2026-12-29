'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, ClipboardList, Gift, House, Search, Settings, Trophy, UserRound } from 'lucide-react';
import type { Occurrence, Theme } from '@madp/event-themes';
import { motifSvg, startShow, type Show } from '@madp/event-themes/runtime';
import type { SpecialEventRow } from '@madp/contracts';
import { useDarkLook } from '@/components/event-theme';
import { PARTS } from '@/components/event-parts';
import { Flag } from '@/components/country';
import { cn } from '@/lib/cn';

export const CATEGORY: Record<SpecialEventRow['category'], { label: string; colour: string }> = {
  national: { label: 'National days', colour: '#f97316' },
  international: { label: 'International and UN days', colour: '#0ea5e9' },
  festival: { label: 'Festivals', colour: 'var(--v2)' },
  professional: { label: 'Professional days', colour: 'var(--v1)' },
  health: { label: 'Health days', colour: '#10b981' },
  community: { label: 'Community days', colour: 'var(--v3)' },
};
export const LEVEL: Record<SpecialEventRow['level'], string> = {
  1: 'Major',
  2: 'Important',
  3: 'Minor',
  4: 'Month-long',
};
export type AudienceName = 'consumer' | 'professional' | 'teen' | 'patient' | 'caregiver' | 'hcp' | 'admin';
export const AUDIENCE: Record<AudienceName, string> = {
  consumer: 'Consumer',
  professional: 'Business professional',
  teen: 'Teen',
  patient: 'Patient',
  caregiver: 'Caregiver',
  hcp: 'Healthcare professional',
  admin: 'MADP console',
};
const MONTH = 'January February March April May June July August September October November December'.split(
  ' ',
);
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Written out here: the server's and the browser's own date formats differ in small ways.
const at = (day: string) => day.split('-').map(Number) as [number, number, number];
export const monthName = (day: string) => MONTH[at(day)[1] - 1]!;
export const shortDay = (day: string) => `${at(day)[2]} ${monthName(day).slice(0, 3)}`;
export const longDay = (day: string) =>
  `${WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${shortDay(day)} ${at(day)[0]}`;
export const span = (a: string, b: string) => (a === b ? longDay(a) : `${shortDay(a)} – ${longDay(b)}`);

/** The event's own centrepiece on its own colours. */
export function EventIcon({
  theme,
  size = 40,
  className,
}: {
  theme: Theme;
  size?: number;
  className?: string;
}) {
  const [hero] = theme.hero.split(':');
  const flag = hero === 'flag' ? theme.hero.split(':')[1] : null;
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center overflow-hidden rounded-xl shadow-soft', className)}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 20%, color-mix(in oklab, ${theme.pal[0]} 30%, white), color-mix(in oklab, ${theme.pal[1]} 34%, white))`,
      }}
    >
      {flag ? (
        <Flag code={flag} className="!w-[62%]" />
      ) : (
        <span
          className="contents"
          // Drawings from MADP's own library, never text from a person.
          dangerouslySetInnerHTML={{ __html: motifSvg(hero!, theme.pal, Math.round(size * 0.72)) }}
        />
      )}
    </span>
  );
}

const MENU = [
  ['Home', House],
  ['Surveys', ClipboardList],
  ['Rewards', Gift],
  ['Achievements', Trophy],
  ['Profile', UserRound],
  ['Settings', Settings],
] as const;

/** A dashboard as it looks on a chosen day: the same code the member sites run, on simplified page content. */
export function EventPreview({
  events,
  day,
  country,
  audience,
  phone,
  onPick,
}: {
  events: Occurrence[];
  day: string;
  country: string;
  audience: AudienceName;
  phone?: boolean;
  onPick?: (id: string | null) => void;
}) {
  const dark = useDarkLook();
  const [night, setNight] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const banner = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const picked = useRef(onPick);
  picked.current = onPick;
  useEffect(() => {
    const s = startShow({
      events,
      day,
      country,
      audience,
      dark,
      name: 'Asha',
      preview: true,
      page: page.current,
      skin: { target: frame.current!, parts: PARTS },
      colours: (t, c) => {
        setNight(!!t?.dark);
        frame.current?.style.setProperty('--accent', t?.accent ?? '');
        frame.current?.style.setProperty('--accent-soft', t?.soft ?? '');
        picked.current?.(c?.main.id ?? null);
      },
    });
    s.banner(banner.current);
    show.current = s;
    return () => s.destroy();
    // Later changes go through update(), so the scene is not rebuilt for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => show.current?.update({ events, day, country, audience, dark }),
    [events, day, country, audience, dark],
  );
  return (
    <div
      ref={frame}
      // The transform keeps the page picture, which is fixed to the window on a real dashboard, inside this frame.
      className={cn(
        'relative isolate mx-auto w-full translate-z-0 overflow-hidden rounded-3xl border border-border bg-bg text-fg shadow-lift transition-[max-width] duration-300',
        phone ? 'max-w-[380px]' : 'max-w-full',
        night && 'dark',
      )}
      style={{ transform: 'translateZ(0)' }}
    >
      <div ref={page} className="pointer-events-none absolute inset-0 -z-10" aria-hidden />
      <div className="ev-top flex h-12 items-center gap-3 border-b border-border px-4" aria-hidden>
        <b className="text-[13px]">Dashboard</b>
        <span className="ml-auto flex w-32 items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-fg-3 sm:w-44">
          <Search className="size-3" /> Search
        </span>
        <Bell className="size-4" />
      </div>
      <div className="flex">
        {phone ? null : (
          <ul className="ev-side hidden w-44 shrink-0 space-y-1 p-3 sm:block" aria-hidden>
            {MENU.map(([label, Icon], i) => (
              <li key={label}>
                <a
                  aria-current={i === 0 ? 'page' : undefined}
                  className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[12px] font-medium"
                >
                  <span className="ev-tile grid size-7 shrink-0 place-items-center rounded-lg">
                    <Icon className="size-3.5" />
                  </span>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="min-w-0 flex-1 p-4 pb-36 sm:p-5 sm:pb-36">
          <div ref={banner} />
          <div className={cn('grid gap-3', phone ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')} aria-hidden>
            {['Points', 'Surveys', 'Streak', 'Profile'].map((l) => (
              <div key={l} className="ev-card rounded-2xl border border-border bg-surface p-3.5 shadow-soft">
                <p className="text-[11px] font-semibold text-fg-3">{l}</p>
                <div className="mt-2 h-3 w-2/3 rounded-full bg-accent" />
                <div className="mt-2 h-2 w-full rounded-full bg-accent-soft" />
              </div>
            ))}
          </div>
          <div
            className="ev-card mt-3 rounded-2xl border border-border bg-surface p-4 shadow-soft"
            aria-hidden
          >
            <p className="text-[13px] font-semibold">New survey for you</p>
            <p className="mt-1 text-[12px] text-fg-3">10 minutes, 250 points</p>
            <span className="btn-shine mt-3 inline-block rounded-xl px-3.5 py-1.5 text-[12px] font-medium text-white">
              Start
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import type { Occurrence, Theme } from '@madp/event-themes';
import { motifSvg, startShow, type Show } from '@madp/event-themes/runtime';
import type { SpecialEventRow } from '@madp/contracts';
import { useTheme } from 'next-themes';
import { Flag } from '@/components/country';
import { cn } from '@/lib/cn';

export const CATEGORY: Record<SpecialEventRow['category'], { label: string; colour: string }> = {
  national: { label: 'National days', colour: '#f97316' },
  international: { label: 'International and UN days', colour: '#0ea5e9' },
  festival: { label: 'Festivals', colour: '#a855f7' },
  professional: { label: 'Professional days', colour: '#6366f1' },
  health: { label: 'Health days', colour: '#10b981' },
  community: { label: 'Community days', colour: '#ec4899' },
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
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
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
      colours: (t, c) => {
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
        'relative isolate mx-auto w-full translate-z-0 overflow-hidden rounded-3xl border border-border bg-bg shadow-lift transition-[max-width] duration-300',
        phone ? 'max-w-[380px]' : 'max-w-full',
      )}
      style={{ transform: 'translateZ(0)' }}
    >
      <div ref={page} className="pointer-events-none absolute inset-0 -z-10" aria-hidden />
      <div className="p-4 sm:p-5">
        <div ref={banner} />
        <div className={cn('grid gap-3', phone ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')} aria-hidden>
          {['Points', 'Surveys', 'Streak', 'Profile'].map((l) => (
            <div key={l} className="rounded-2xl border border-border bg-surface/90 p-3.5 shadow-soft">
              <p className="text-[11px] font-semibold text-fg-3">{l}</p>
              <div className="mt-2 h-3 w-2/3 rounded-full bg-accent" />
              <div className="mt-2 h-2 w-full rounded-full bg-accent-soft" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

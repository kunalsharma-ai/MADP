import { useId } from 'react';
import { cn } from '@/lib/cn';

const STREAMS = ['M22 99V36Q22 21 33 32L60 60', 'M98 99V36Q98 21 87 32L60 60', 'M60 99V60'] as const;
/** Blue is T2O, teal is MHO, orange is MFR; each runs into the violet core, which is MADP. */
const TONES = [
  ['#1f6bff', '#8b5cf6', 22],
  ['#12d6b4', '#8b5cf6', 98],
  ['#ff8a00', '#ff4fa0', 60],
] as const;

/**
 * The MADP logo (Kunal, 29 Dec 2026). Pure SVG and CSS, so it costs nothing to show anywhere. `motion`: `draw` draws it
 * once, `live` runs light along the streams (loading), `hover` draws it again when its `group` is pointed at. The logo
 * keeps its own colours in every colour theme. Under prefers-reduced-motion it is still.
 */
export function MadpLogo({
  size = 40,
  motion,
  className,
  label = 'MADP',
}: {
  size?: number;
  motion?: 'draw' | 'live' | 'hover';
  className?: string;
  /** Empty when the name stands beside it. */
  label?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={cn('madp-logo shrink-0 overflow-visible', motion && `madp-${motion}`, className)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <defs>
        {TONES.map(([from, to, x], i) => (
          <linearGradient key={x} id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1={x} y1={99} x2={60} y2={60}>
            <stop stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      {[2, 0, 1].map((i) => (
        <path key={i} className="s" pathLength={1} d={STREAMS[i]} stroke={`url(#${id}${i})`} />
      ))}
      {STREAMS.map((d) => (
        <path key={d} className="f" pathLength={1} d={d} />
      ))}
      <circle className="r" cx="60" cy="60" r="12" fill="none" stroke="#c4b5fd" strokeWidth="2" />
      <circle className="c" cx="60" cy="60" r="12.5" fill="#fff" stroke="#7c3aed" strokeWidth="5" />
    </svg>
  );
}

/** The small working sign inside buttons and lists, in place of a plain spinner. Size it with `className`. */
export function MadpSpin({ className }: { className?: string }) {
  return <MadpLogo motion="live" label="" className={cn('inline-block', className)} />;
}

/** The loading screen of a page or a big block. Appears only when the wait passes a third of a second. */
export function MadpLoader({ text = 'Loading', className }: { text?: string; className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn('madp-loader grid min-h-[60vh] place-content-center justify-items-center gap-5', className)}
    >
      <MadpLogo size={104} motion="live" label="" />
      <p className="text-[15px] font-semibold text-fg-2">{text}</p>
      <span className="block h-1 w-40 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <span className="madp-line block h-full w-1/2 rounded-full" />
      </span>
    </div>
  );
}

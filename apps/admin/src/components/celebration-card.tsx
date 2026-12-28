'use client';
// A portal message with a celebration look (MADP Portal messages, Style: New Year, Festival or Thank you; contract 1.17.0).
// MADP uses it for the preview, so keep this file and celebration.css in step with the three panels' CelebrationCard.jsx.
// The same card runs on Turn2Opinion, MyFrequentRewards and MyHealthOpinions; the site passes its logo, colours and button.
// The words are the admin's own. Confetti falls once when the message opens, never with reduced motion. Art is inline SVG.
import { useEffect, useState, type ReactNode } from 'react';
import './celebration.css';

export type Look = 'new_year' | 'festival' | 'thank_you';
export const isCelebration = (style: string | undefined): style is Look =>
  style === 'new_year' || style === 'festival' || style === 'thank_you';

const EMOJI = { new_year: '🎆', festival: '🎊', thank_you: '💛' };
/** The small tile of a celebration message in an inbox list. */
export function CelebrationMark({ style }: { style: Look }) {
  return (
    <span className="cele-mark" data-look={style} aria-hidden="true">
      {EMOJI[style]}
    </span>
  );
}

/** The year a New Year message is about: from October on it is the coming one. */
export function newYearOf(at?: string | Date | null) {
  const d = at ? new Date(at) : new Date();
  const ok = Number.isNaN(d.getTime()) ? new Date() : d;
  return ok.getFullYear() + (ok.getMonth() >= 9 ? 1 : 0);
}

const vars = (v: Record<string, string>) => v as React.CSSProperties;
const f = (n: number) => Math.round(n * 10) / 10; // the same text on the server and in the browser

function Burst({
  x,
  y,
  r,
  n,
  color,
  delay,
}: {
  x: number;
  y: number;
  r: number;
  n: number;
  color: string;
  delay: number;
}) {
  return (
    <g
      className="cele-burst"
      style={vars({ '--o': `${x}px ${y}px`, '--w': `${delay}s` })}
      stroke={color}
      fill={color}
      strokeLinecap="round"
    >
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        const k = i % 2 ? 0.72 : 1;
        const [c, s] = [Math.cos(a) * r * k, Math.sin(a) * r * k];
        return (
          <g key={i}>
            <line
              x1={f(x + c * 0.35)}
              y1={f(y + s * 0.35)}
              x2={f(x + c * 0.82)}
              y2={f(y + s * 0.82)}
              strokeWidth="2.6"
            />
            <circle cx={f(x + c)} cy={f(y + s)} r="3" stroke="none" />
          </g>
        );
      })}
    </g>
  );
}

function NewYearArt() {
  return (
    <>
      {Array.from({ length: 34 }, (_, i) => (
        <circle
          key={i}
          className="cele-star"
          style={vars({ '--w': `${(i % 6) * 0.4}s` })}
          cx={(i * 97) % 640}
          cy={(i * 53) % 210}
          r={i % 3 ? 1.3 : 2.1}
          fill="#fff"
        />
      ))}
      <Burst x={112} y={92} r={66} n={16} color="#FFD25E" delay={0} />
      <Burst x={536} y={78} r={72} n={18} color="#7FE3FF" delay={0.5} />
      <Burst x={420} y={44} r={34} n={12} color="#FF8FB8" delay={1} />
      <Burst x={226} y={40} r={30} n={12} color="#B9A2FF" delay={1.3} />
      <path
        d="M0 300V250l36-12 30 14 26-30 34 26 40-14 30 20 44-32 36 24 42-12 38 20 40-30 36 22 44-16 34 20 40-28 30 20 60-14v72z"
        fill="#000"
        opacity=".28"
      />
    </>
  );
}

const FLAGS = ['#FFD25E', '#FF6F91', '#7FE3FF', '#8BE28B', '#FFA24C', '#C7A6FF'];
/** A point on the string that hangs across the card. */
const hang = (t: number, sag: number): [number, number] => [f(t * 640), f(14 + Math.sin(t * Math.PI) * sag)];
const LANTERNS: [number, number, string][] = [
  [70, 96, '#FFD25E'],
  [172, 128, '#FF8FB8'],
  [468, 128, '#7FE3FF'],
  [570, 96, '#FFD25E'],
];
function FestivalArt() {
  return (
    <>
      <path d="M0 14Q320 116 640 14" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" />
      {Array.from({ length: 15 }, (_, i) => {
        const [x, y] = hang((i + 0.5) / 15, 51);
        return <path key={i} d={`M${x - 13} ${y}h26l-13 26z`} fill={FLAGS[i % FLAGS.length]} />;
      })}
      {LANTERNS.map(([x, y, c], i) => (
        <g key={x} className="cele-lantern" style={vars({ '--o': `${x}px 0px`, '--w': `${i * 0.35}s` })}>
          <line x1={x} y1="0" x2={x} y2={y - 26} stroke="#fff" strokeOpacity=".5" strokeWidth="1.6" />
          <circle cx={x} cy={y} r="44" fill={c} opacity=".16" />
          <rect x={x - 10} y={y - 28} width="20" height="7" rx="2" fill="#fff" opacity=".9" />
          <ellipse cx={x} cy={y} rx="25" ry="22" fill={c} />
          <path
            d={`M${x - 9} ${y - 20}q-9 20 0 40M${x + 9} ${y - 20}q9 20 0 40`}
            fill="none"
            stroke="#fff"
            strokeOpacity=".6"
            strokeWidth="2"
          />
          <path
            d={`M${x} ${y + 22}v16M${x - 5} ${y + 22}v11M${x + 5} ${y + 22}v11`}
            stroke={c}
            strokeWidth="2.4"
          />
        </g>
      ))}
    </>
  );
}

const HEART = 'M0 9C-3-1-19-3-19-16c0-9 12-13 19-4 7-9 19-5 19 4C19-3 3-1 0 9z';
const HEARTS: [number, number, number, string][] = [
  [70, 70, 1.1, '#FFD25E'],
  [150, 150, 0.8, '#fff'],
  [210, 54, 0.65, '#FFC2D6'],
  [440, 58, 0.7, '#fff'],
  [500, 146, 0.95, '#FFD25E'],
  [578, 74, 1.15, '#FFC2D6'],
];
function ThanksArt() {
  return (
    <>
      <circle cx="320" cy="152" r="120" fill="#fff" opacity=".08" />
      <circle cx="320" cy="152" r="82" fill="#fff" opacity=".1" />
      {HEARTS.map(([x, y, s, c], i) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <path
            className="cele-float"
            style={vars({ '--w': `${i * 0.4}s` })}
            d={HEART}
            fill={c}
            opacity=".9"
          />
        </g>
      ))}
      <g transform="translate(320 168) scale(2.6)">
        <path className="cele-beat" d={HEART} fill="#FFD25E" />
        <path
          d="M-9-15c-4 0-6 3-5 6"
          fill="none"
          stroke="#fff"
          strokeOpacity=".85"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    </>
  );
}
const ART = { new_year: NewYearArt, festival: FestivalArt, thank_you: ThanksArt };

function Confetti() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    setOn(true);
    const id = setTimeout(() => setOn(false), 6500);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <span className="cele-confetti" aria-hidden="true">
      {Array.from({ length: 44 }, (_, i) => (
        <i
          key={i}
          style={vars({
            '--x': `${(i * 37) % 100}%`,
            '--d': `${(i % 11) * 0.16}s`,
            '--t': `${2.8 + ((i * 7) % 10) / 5}s`,
            '--r': `${(i * 53) % 360}deg`,
            '--s': `${((i * 29) % 70) - 35}px`,
            background: FLAGS[i % FLAGS.length],
          })}
        />
      ))}
    </span>
  );
}

/**
 * brand: "t2o" | "mfr" | "mho" (colours) · teen: the brighter look · still: the member switched animation off on the site
 * action: the site's own button, when the message has a link
 */
export function CelebrationCard({
  style,
  brand,
  title,
  subtitle,
  body,
  at,
  logo,
  brandName,
  sign,
  teen = false,
  still = false,
  action = null,
  titleId,
}: {
  style: Look;
  brand: string;
  title: string;
  subtitle?: string;
  body?: string;
  at?: string | Date | null;
  logo: string;
  brandName: string;
  sign?: string;
  teen?: boolean;
  still?: boolean;
  action?: ReactNode;
  titleId?: string;
}) {
  const Art = ART[style];
  return (
    <article
      className="cele"
      data-look={style}
      data-brand={brand}
      data-teen={teen || undefined}
      data-still={still || undefined}
      aria-labelledby={titleId}
    >
      <div className="cele-top">
        <svg
          className="cele-art"
          viewBox="0 0 640 300"
          preserveAspectRatio="xMidYMin slice"
          aria-hidden="true"
        >
          <Art />
        </svg>
        <span className="cele-logo">
          <img src={logo} alt={brandName} />
        </span>
        {style === 'new_year' ? (
          <span className="cele-year" aria-hidden="true">
            {newYearOf(at)}
          </span>
        ) : (
          <span className="cele-gap" aria-hidden="true" />
        )}
        <h2 id={titleId}>{title}</h2>
        {subtitle ? <p className="cele-sub">{subtitle}</p> : null}
      </div>
      <div className="cele-body">
        {body ? <p>{body}</p> : null}
        {action}
        {sign ? <p className="cele-sign">{sign}</p> : null}
      </div>
      {still ? null : <Confetti />}
    </article>
  );
}

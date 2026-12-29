'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const COLOURS = ['var(--v1)', 'var(--v3)', '#f59e0b', '#10b981', '#06b6d4', 'var(--v2)', '#f43f5e'];

/** A short burst of confetti each time `fire` changes to a new number. Hidden under reduced motion (globals.css). */
export function Confetti({ fire }: { fire: number }) {
  const [bits, setBits] = useState<
    { id: string; left: number; c: string; drift: number; dur: number; delay: number }[]
  >([]);
  useEffect(() => {
    if (!fire) return;
    setBits(
      Array.from({ length: 70 }, (_, i) => ({
        id: `${fire}-${i}`,
        left: Math.random() * 100,
        c: COLOURS[i % COLOURS.length]!,
        drift: (Math.random() - 0.5) * 240,
        dur: 1.8 + Math.random() * 1.6,
        delay: Math.random() * 0.4,
      })),
    );
    const t = setTimeout(() => setBits([]), 4200);
    return () => clearTimeout(t);
  }, [fire]);
  if (!bits.length) return null;
  return createPortal(
    <>
      {bits.map((b) => (
        <span
          key={b.id}
          className="confetti-bit"
          aria-hidden
          style={{
            left: `${b.left}vw`,
            background: b.c,
            animationDelay: `${b.delay}s`,
            ['--drift' as string]: `${b.drift}px`,
            ['--dur' as string]: `${b.dur}s`,
          }}
        />
      ))}
    </>,
    document.body,
  );
}

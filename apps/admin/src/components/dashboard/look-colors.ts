'use client';

import { useSyncExternalStore } from 'react';

let pen: CanvasRenderingContext2D | null = null;
/** A CSS colour (a theme variable, color-mix, oklch) as red, green, blue: canvas and chart colours need real numbers. */
export function rgbOf(css: string, fallback = '#6366f1'): number[] {
  const probe = document.createElement('i');
  probe.style.color = fallback;
  probe.style.color = css;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  pen ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
    willReadFrequently: true,
  });
  if (!pen) return [99, 102, 241];
  pen.clearRect(0, 0, 1, 1);
  pen.fillStyle = color;
  pen.fillRect(0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}
export const realColor = (css: string, fallback?: string) =>
  css.startsWith('#')
    ? css
    : `#${rgbOf(css, fallback)
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('')}`;

const key = () =>
  `${document.documentElement.dataset.look ?? ''}|${document.documentElement.style.getPropertyValue('--v1')}`;
function watch(change: () => void) {
  const o = new MutationObserver(change);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'style'] });
  return () => o.disconnect();
}
/** Changes when the console's colour theme does, so charts drawn on a canvas are drawn again. */
export const useLookKey = () => useSyncExternalStore(watch, key, () => '');

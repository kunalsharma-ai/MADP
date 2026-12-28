'use client';

import { useState } from 'react';

/**
 * A member's social follow or social reward screenshot, loaded lazily through MADP's own server (never straight from the panel).
 * `thumb` is the small preview in the queue; the full one is on the request. Either opens the full image in a new tab.
 */
export function SocialFollowShot({
  id,
  brand,
  alt,
  thumb,
  screen = 'social-follows',
}: {
  id: string;
  brand: string;
  alt: string;
  thumb?: boolean;
  screen?: 'social-follows' | 'social-rewards';
}) {
  const [failed, setFailed] = useState(false);
  const src = `/${screen}/${id}/screenshot?brand=${encodeURIComponent(brand)}`;
  if (failed)
    return (
      <p className="text-[11.5px] text-fg-3">
        {thumb
          ? 'File can’t be shown. Open the request to see why.'
          : 'The screenshot could not be loaded. Reload the page; if it stays, the panel may need its update.'}
      </p>
    );
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" title="Open the full screenshot in a new tab">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private image MADP's server passes on, not a static asset */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={
          thumb
            ? 'h-16 w-16 rounded-lg border border-border bg-surface-2 object-cover transition hover:scale-105'
            : 'mt-1 max-h-[28rem] w-auto max-w-full rounded-xl border border-border object-contain'
        }
      />
    </a>
  );
}

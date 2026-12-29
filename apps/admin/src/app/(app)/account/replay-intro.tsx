'use client';

import { Play } from 'lucide-react';
import { REPLAY_INTRO } from '@/components/intro';
import { btn } from '@/components/ui';

export function ReplayIntro() {
  return (
    <div className="px-5 py-4">
      <button
        type="button"
        className={btn.secondary}
        onClick={() => window.dispatchEvent(new Event(REPLAY_INTRO))}
      >
        <Play className="size-4" aria-hidden /> Play the intro again
      </button>
    </div>
  );
}

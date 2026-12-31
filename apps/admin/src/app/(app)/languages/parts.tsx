'use client';

import { toast } from 'sonner';
import { LU_STATES, type LuDone, type LuEntryRow, type LuState } from '@madp/contracts';
import { Badge } from '@/components/ui';

/** "12 published", and why the others stayed where they are. */
export const sayDone = (word: string) => (r: LuDone) => {
  if (r.done) toast.success(`${r.done} ${r.done === 1 ? 'entry' : 'entries'} ${word}`);
  for (const l of r.left.slice(0, 4)) toast.warning(`${l.id} stays as it is. ${l.why}`, { duration: 12_000 });
  if (r.left.length > 4) toast.warning(`${r.left.length - 4} more stay as they are.`);
};

const TONES: Record<LuState, 'neutral' | 'accent' | 'teal' | 'warn'> = {
  draft: 'neutral',
  review: 'warn',
  approved: 'accent',
  published: 'teal',
};
export function StateBadge({ e }: { e: Pick<LuEntryRow, 'state' | 'live' | 'changed'> }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={TONES[e.state]}>{LU_STATES[e.state]}</Badge>
      {e.live && e.changed ? <Badge tone="teal">Members see the earlier version</Badge> : null}
    </span>
  );
}

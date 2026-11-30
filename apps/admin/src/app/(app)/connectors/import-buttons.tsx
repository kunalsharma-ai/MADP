'use client';

import { useTransition } from 'react';
import { toast } from 'sonner';
import { retryDeadLetters, runImport, runSync } from '../../actions';
import { btn } from '@/components/ui';

export function ImportButtons({ panel }: { panel: string }) {
  const [pending, start] = useTransition();
  const go = (dryRun: boolean) =>
    start(async () => {
      try {
        const res = await runImport(panel, dryRun);
        if (!res.ok) return void toast.error(res.error);
        const r = res.data;
        const n = r.counts as Record<string, number>;
        if (r.status === 'succeeded')
          toast.success(
            `${panel.toUpperCase()} ${dryRun ? 'dry run' : 'import'} finished: ${n.respondentsSeen} respondents, ${n.questions} questions${dryRun ? ' (nothing written)' : ''}`,
          );
        else toast.error(`${panel.toUpperCase()} import failed: ${r.error ?? 'unknown error'}`);
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return (
    <div className="flex gap-2 pt-1">
      <button className={btn.secondary} disabled={pending} onClick={() => go(true)}>
        Dry run
      </button>
      <button className={btn.primary} disabled={pending} onClick={() => go(false)}>
        {pending ? 'Running…' : 'Run import'}
      </button>
    </div>
  );
}

export function RetryDeadLettersButton({ panel }: { panel: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className={btn.secondary}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const r = await retryDeadLetters(panel);
            if (r.stillOpen) toast.warning(`${r.resolved} resolved, ${r.stillOpen} still failing`);
            else toast.success(`${r.resolved} batch(es) re-imported`);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })
      }
    >
      {pending ? 'Retrying…' : 'Retry now'}
    </button>
  );
}

export function SyncNowButton({ panel }: { panel: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className={btn.secondary}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const res = await runSync(panel);
            if (!res.ok) return void toast.error(res.error);
            const r = res.data;
            const n = (r.counts ?? {}) as Record<string, number>;
            if (r.status === 'succeeded')
              toast.success(
                `${panel.toUpperCase()} sync: ${n.respondentsSeen} members and ${n.answersChanged} answers changed, ${n.membersRemoved} removed`,
              );
            else if (r.status === 'not_supported')
              toast.warning(`${panel.toUpperCase()} does not serve the changes feed yet: ${r.error ?? ''}`);
            else toast.error(`${panel.toUpperCase()} sync failed: ${r.error ?? 'unknown error'}`);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })
      }
    >
      {pending ? 'Syncing…' : 'Sync changes now'}
    </button>
  );
}

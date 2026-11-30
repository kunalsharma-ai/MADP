'use client';

import { useTransition } from 'react';
import { toast } from 'sonner';
import { importJob, refreshConnectors, retryDeadLetters, runImport, runSync } from '../../actions';
import { btn } from '@/components/ui';

/** How long the console keeps waiting for a background import before leaving it to the history table. */
const WAIT_MS = 30 * 60_000;

export function ImportButtons({ panel }: { panel: string }) {
  const [pending, start] = useTransition();
  const name = panel.toUpperCase();
  const go = (dryRun: boolean) =>
    start(async () => {
      const what = dryRun ? 'dry run' : 'import';
      const res = await runImport(panel, dryRun);
      if (!res.ok) return void toast.error(res.error);
      if (res.data.status !== 'running') {
        // An older API answers with the finished run.
        return void report(name, what, dryRun, res.data);
      }
      const id = toast.loading(`${name} ${what} started. It keeps running if you leave this page.`);
      const until = Date.now() + WAIT_MS;
      while (Date.now() < until) {
        await new Promise((r) => setTimeout(r, 5_000));
        const job = await importJob(res.data.jobId);
        if (!job.ok) continue;
        if (job.data.status === 'running') continue;
        toast.dismiss(id);
        await refreshConnectors();
        return void report(name, what, dryRun, job.data);
      }
      toast.dismiss(id);
      toast.info(`${name} ${what} is still running. Its result will appear in the import history.`);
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

function report(
  name: string,
  what: string,
  dryRun: boolean,
  r: { status: string; error?: string | null; counts?: Record<string, unknown> | null },
) {
  const n = (r.counts ?? {}) as Record<string, number>;
  if (r.status === 'succeeded')
    toast.success(
      `${name} ${what} finished: ${n.respondentsSeen ?? 0} respondents, ${n.questions ?? 0} questions${dryRun ? ' (nothing written)' : ''}`,
    );
  else toast.error(`${name} ${what} failed: ${r.error ?? 'unknown error'}`);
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

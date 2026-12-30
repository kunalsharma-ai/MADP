'use client';

import { useState } from 'react';
import type { ConnectJob, ConnectJobSettings } from '@madp/contracts';
import { jobAction, jobSettingsAction } from '@/app/connect-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, input } from '@/components/ui';
import { AskReason, SaveBar, useChange } from './parts';

const SWITCHES = [
  ['enabled', 'Jobs', 'The whole section, for everybody'],
  ['posting', 'Post a job', 'Every adult member may post one'],
  ['applications', 'Apply for a job', 'Off: jobs can be read, not applied for'],
  ['cv', 'CV with the application', 'Only the person who posted the job can open it'],
  ['documents', 'Documents with a job', 'Added by the person who posted it, to look at only'],
  ['comments', 'Comments on a job', 'Text only, with “I’m interested”'],
  ['alerts', 'Tell people about a new job', 'Only members whose badge says they look for work'],
] as const;
const LIMITS = [
  ['maxFileMb', 'Size of a CV or document, in MB', 3],
  ['postsPerDay', 'Jobs one person may post a day', 50],
  ['applicationsPerDay', 'Applications one person may send a day', 200],
  ['commentsPerHour', 'Comments one person may write an hour', 200],
  ['alertsPerDay', 'Job notifications one person gets a day', 20],
] as const;

export function JobSettings({ s, ro }: { s: ConnectJobSettings; ro: boolean }) {
  const { pending, run } = useChange();
  const [v, set] = useState(s);
  const bad = LIMITS.find(([k, , max]) => !Number.isInteger(v[k]) || v[k] < 1 || v[k] > max);
  return (
    <Card>
      <CardHeader
        title="What members can do"
        hint="Counts for the SampConnect app and all panels alike. Teens never see Jobs."
      />
      <ul className="divide-y divide-border">
        {SWITCHES.map(([k, name, hint]) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <span>
              <span className="block text-[13.5px] font-medium">{name}</span>
              <span className="text-[12.5px] text-fg-3">{hint}</span>
            </span>
            <span className="flex items-center gap-2">
              <Toggle on={v[k]} label={name} readOnly={ro} onClick={() => set({ ...v, [k]: !v[k] })} />
              <ToggleLabel on={v[k]} />
            </span>
          </li>
        ))}
      </ul>
      <div className="grid gap-4 border-t border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {LIMITS.map(([k, name, max]) => (
          <label key={k}>
            <span className="mb-1 block text-[12.5px] font-medium text-fg-2">
              {name} (1 to {max})
            </span>
            <input
              type="number"
              min={1}
              max={max}
              className={input}
              value={v[k] || ''}
              disabled={ro}
              onChange={(e) => set({ ...v, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          problem={bad ? `“${bad[1]}” can be 1 to ${bad[2]}` : null}
          changed={JSON.stringify(v) !== JSON.stringify(s)}
          onSave={(reason, clear) => run(() => jobSettingsAction({ ...v, reason }), 'Saved', clear)}
        />
      )}
    </Card>
  );
}

export function JobAction({ job }: { job: ConnectJob }) {
  const gone = job.status === 'removed';
  return (
    <AskReason
      label={gone ? 'Bring back' : 'Take down'}
      danger={!gone}
      done={gone ? 'The job is back' : 'Taken down. Nobody can find or open it any more.'}
      work={(reason) => jobAction(job.jobId, gone ? 'restore' : 'remove', reason)}
    />
  );
}

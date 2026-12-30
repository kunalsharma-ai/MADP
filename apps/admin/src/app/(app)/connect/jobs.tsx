'use client';

import { useState } from 'react';
import {
  CONNECT_JOB_CATEGORIES,
  CONNECT_JOB_EXPERIENCE,
  CONNECT_JOB_REVIEW,
  CONNECT_JOB_TYPES,
  type ConnectJob,
  type ConnectJobCompany,
  type ConnectJobSettings,
} from '@madp/contracts';
import { jobAction, jobCompanyAction, jobFeatureAction, jobSettingsAction } from '@/app/connect-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, input, pill } from '@/components/ui';
import { AskReason, SaveBar, flip, useChange } from './parts';

const SWITCHES = [
  ['enabled', 'Jobs', 'The whole section, for everybody'],
  ['discovery', 'Find a job', 'Off: people see only their own jobs and applications'],
  ['posting', 'Post a job', 'Every adult member may post one'],
  ['applications', 'Apply for a job', 'Off: jobs can be read, not applied for'],
  ['questions', 'Own questions', 'An employer adds questions to the application'],
  ['comments', 'Comments on a job', 'Text only, with “I’m interested”'],
  ['alerts', 'Tell people about a new job', 'Only members whose badge says they look for work'],
] as const;
const LIMITS = [
  ['postsPerDay', 'Jobs one person may post a day', 1, 50],
  ['openJobs', 'Open jobs one person may have at once', 1, 500],
  ['applicationsPerDay', 'Applications one person may send a day', 1, 200],
  ['commentsPerHour', 'Comments one person may write an hour', 1, 200],
  ['alertsPerDay', 'Job notifications one person gets a day', 1, 20],
  ['keepDays', 'Days an application stays after the job ended, 0 for always', 0, 3650],
] as const;
/** What a new job can say; a choice that is off is not offered any more. Jobs already online keep it. */
const CHOICES = [
  ['offCategories', 'Categories', CONNECT_JOB_CATEGORIES],
  ['offTypes', 'Employment', CONNECT_JOB_TYPES],
  ['offExperience', 'Experience', CONNECT_JOB_EXPERIENCE],
] as const;

const codes = (text: string) => [
  ...new Set(
    text
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean),
  ),
];

export function JobSettings({ s, ro }: { s: ConnectJobSettings; ro: boolean }) {
  const { pending, run } = useChange();
  const [v, set] = useState(s);
  const [money, setMoney] = useState(s.offCurrencies.join(', '));
  const now = { ...v, offCurrencies: codes(money) };
  const limit = LIMITS.find(([k, , min, max]) => !Number.isInteger(v[k]) || v[k] < min || v[k] > max);
  const none = CHOICES.find(([k, , all]) => v[k].length >= Object.keys(all).length);
  const problem = limit
    ? `“${limit[1]}” can be ${limit[2]} to ${limit[3]}`
    : none
      ? `${none[1]}: leave at least one on`
      : now.offCurrencies.some((c) => !/^[A-Z]{3}$/.test(c))
        ? 'Write currencies with their 3 letters, such as USD'
        : null;
  return (
    <Card>
      <CardHeader
        title="What members can do"
        hint="Counts for the SampConnect app and all panels alike. Teens never see Jobs. Nobody can upload a CV or a file."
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
      <div role="group" aria-labelledby="job-review" className="border-t border-border px-5 py-4">
        <p id="job-review" className="mb-2 text-[13.5px] font-medium">
          Which new jobs do you want to check first?
        </p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(CONNECT_JOB_REVIEW).map(([k, name]) => (
            <button
              key={k}
              type="button"
              disabled={ro}
              aria-pressed={v.review === k}
              className={pill(v.review === k)}
              onClick={() => set({ ...v, review: k as ConnectJobSettings['review'] })}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] text-fg-3">
          A rule marks a job that asks for money, bank details or papers, that is online already, or whose pay
          is far above what is usual. It waits under “To check”.
        </p>
      </div>
      <div className="grid gap-4 border-t border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {LIMITS.map(([k, name, min, max]) => (
          <label key={k} className="flex flex-col justify-end">
            <span className="mb-1 block text-[12.5px] font-medium text-fg-2">
              {name} ({min} to {max})
            </span>
            <input
              type="number"
              min={min}
              max={max}
              className={input}
              value={Number.isNaN(v[k]) ? '' : v[k]}
              disabled={ro}
              onChange={(e) => set({ ...v, [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <details className="border-t border-border px-5 py-4">
        <summary className="cursor-pointer text-[13.5px] font-medium">
          What a new job can be: categories, employment, experience, currency
        </summary>
        <div className="mt-4 flex flex-col gap-5">
          {CHOICES.map(([k, name, all]) => (
            <fieldset key={k}>
              <legend className="mb-2 text-[12.5px] font-medium text-fg-2">{name}</legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(all).map(([id, label]) => {
                  const on = !(v[k] as string[]).includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={ro}
                      aria-pressed={on}
                      className={pill(on)}
                      onClick={() => set({ ...v, [k]: flip(v[k] as string[], id) })}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <label>
            <span className="mb-1 block text-[12.5px] font-medium text-fg-2">
              Currencies that are off, such as USD, EUR
            </span>
            <input
              className={`${input} max-w-md`}
              value={money}
              disabled={ro}
              placeholder="None"
              onChange={(e) => setMoney(e.target.value)}
            />
          </label>
        </div>
      </details>
      {ro ? null : (
        <SaveBar
          pending={pending}
          problem={problem}
          changed={JSON.stringify(now) !== JSON.stringify(s)}
          onSave={(reason, clear) => run(() => jobSettingsAction({ ...now, reason }), 'Saved', clear)}
        />
      )}
    </Card>
  );
}

export function JobAction({ job }: { job: ConnectJob }) {
  const { jobId: id, status, featured } = job;
  if (status === 'removed')
    return (
      <AskReason
        label="Bring back"
        done="The job is back"
        work={(reason) => jobAction(id, 'restore', reason)}
      />
    );
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {status === 'review' ? (
        <AskReason
          primary
          label="Put online"
          done="The job is online"
          work={(reason) => jobAction(id, 'release', reason)}
        />
      ) : null}
      {status === 'open' ? (
        <AskReason
          label={featured ? 'Stop featuring' : 'Feature'}
          done={featured ? 'Not featured any more' : 'Featured. It shows at the top of Jobs.'}
          work={(reason) => jobFeatureAction(id, !featured, reason)}
        />
      ) : null}
      <AskReason
        danger
        label="Take down"
        done="Taken down. Nobody can find or open it any more."
        work={(reason) => jobAction(id, 'remove', reason)}
      />
    </span>
  );
}

export function CompanyAction({ company }: { company: ConnectJobCompany }) {
  const { companyId, verified } = company;
  return (
    <AskReason
      label={verified ? 'Take the tick away' : 'Verify'}
      danger={verified}
      done={verified ? 'The tick is gone' : 'Verified. Its jobs show the tick.'}
      work={(reason) => jobCompanyAction(companyId, !verified, reason)}
    />
  );
}

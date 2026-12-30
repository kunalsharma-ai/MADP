'use client';

import { useState } from 'react';
import { ConnectTrustedSite, type ConnectTextGuard } from '@madp/contracts';
import { saveRulesAction } from '@/app/connect-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, btn, input } from '@/components/ui';
import { SaveBar, useChange } from './parts';

/** The switch and the trusted websites for what members write to each other. */
export function GuardForm({ view, ro }: { view: ConnectTextGuard; ro: boolean }) {
  const { pending, run } = useChange();
  const [on, setOn] = useState(view.enabled);
  const [sites, setSites] = useState(view.trusted);
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const changed = on !== view.enabled || JSON.stringify(sites) !== JSON.stringify(view.trusted);
  const add = () => {
    const r = ConnectTrustedSite.safeParse(next);
    if (!r.success) return setError(r.error.issues[0]?.message ?? 'Use a website name like example.com');
    setSites([...new Set([...sites, r.data])].sort());
    setNext('');
    setError(null);
  };
  return (
    <Card>
      <CardHeader
        title="Links, numbers and codes between members"
        hint="Checked on SampConnect’s server in chats, comments, status, profiles, names, jobs, game chat and calendar invitations, in the full app and in every panel."
      />
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <Toggle
          on={on}
          readOnly={ro}
          pending={on !== view.enabled}
          label="Stop unknown links, numbers and codes"
          onClick={() => setOn(!on)}
        />
        <ToggleLabel on={on} />
        <p className="min-w-60 flex-1 text-[13px] text-fg-2">
          {on
            ? 'Members can’t send each other links to unknown websites, phone numbers, e-mail addresses, UPI or bank details, OTPs and other codes.'
            : 'Off: only links known to be dangerous and clear fraud are stopped.'}
        </p>
      </div>
      <div className="border-t border-border px-5 py-4">
        <h3 className="text-[13px] font-medium">Trusted websites</h3>
        <p className="mt-0.5 text-xs text-fg-3">
          Links to these may be sent. Add only websites where nobody else can put up a page: with google.com,
          for example, anybody’s form would pass.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="trusted-sites">
          {sites.map((s) => (
            <li
              key={s}
              className="flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-1 ps-3 pe-1.5 text-[13px]"
            >
              {s}
              {ro ? (
                <span className="pe-1" />
              ) : (
                <button
                  type="button"
                  aria-label={`Remove ${s}`}
                  className="grid size-6 place-items-center rounded-full text-fg-3 hover:text-danger"
                  onClick={() => setSites(sites.filter((x) => x !== s))}
                >
                  ×
                </button>
              )}
            </li>
          ))}
          {sites.length ? null : <li className="text-[13px] text-fg-3">None: no link may be sent.</li>}
        </ul>
        {ro ? null : (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              className={`${input} max-w-72`}
              value={next}
              maxLength={300}
              aria-label="Website to trust"
              placeholder="example.com"
              onChange={(e) => {
                setNext(e.target.value);
                setError(null);
              }}
            />
            <button type="submit" className={btn.secondary} disabled={!next.trim()}>
              Add
            </button>
            {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
          </form>
        )}
        <p className="mt-3 text-xs text-fg-3">
          Not checked: the chat with the Support Team, what MADP posts, and a company’s own workspace. In a
          job application people may give each other a phone number and an e-mail address.
        </p>
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={changed}
          problem={next.trim() ? 'Press Add first, or empty the field.' : null}
          onSave={(reason, clear) =>
            run(
              () => saveRulesAction({ textGuard: { enabled: on, trusted: sites }, reason }),
              'Saved. SampConnect follows within seconds.',
              clear,
            )
          }
        />
      )}
    </Card>
  );
}

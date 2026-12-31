'use client';

import { toast } from 'sonner';
import type { LuPolicy } from '@madp/contracts';
import { loadPreparedAction, savePolicyAction } from '@/app/language-actions';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, btn, fmt } from '@/components/ui';
import { useDo } from '../library/lib';

export function Prepared({ code, name, n, can }: { code: string; name: string; n: number; can: boolean }) {
  const { pending, run } = useDo();
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
      <span>
        <b>{name}</b> <span className="text-fg-3">{fmt(n)} entries</span>
      </span>
      {can ? (
        <button
          type="button"
          className={btn.secondary}
          disabled={pending}
          onClick={() =>
            run(
              () => loadPreparedAction(code),
              (r) => {
                toast.success(`${fmt(r.added)} drafts added for ${name}`);
                if (r.wrong.length) toast.warning(`${r.wrong.length} were refused. ${r.wrong[0]!.why}`);
              },
            )
          }
        >
          {pending ? 'Loading…' : 'Load as drafts'}
        </button>
      ) : null}
    </li>
  );
}

const SWITCHES: { key: keyof LuPolicy; label: string; text: string }[] = [
  {
    key: 'on',
    label: 'Members see Language Universe',
    text: 'Off: it disappears from My Library. Nobody’s progress is lost.',
  },
  {
    key: 'speechCheck',
    label: 'Check speech with the browser',
    text: 'Compares what the browser understood with the sentence. It is not a pronunciation score. Chrome sends the member’s voice to Google for it, so members are told first.',
  },
];
export function Switches({ policy, can }: { policy: LuPolicy; can: boolean }) {
  const { pending, run } = useDo();
  return (
    <Card>
      <CardHeader title="Switches" />
      <ul className="divide-y divide-border">
        {SWITCHES.map((s) => (
          <li key={s.key} className="flex items-start justify-between gap-4 px-5 py-4 text-[13px]">
            <span>
              <b className="block text-fg">{s.label}</b>
              <span className="text-fg-3">{s.text}</span>
            </span>
            <Toggle
              on={policy[s.key]}
              label={s.label}
              pending={pending}
              disabled={!can || pending}
              onClick={
                () =>
                run(() => savePolicyAction({ ...policy, [s.key]: !policy[s.key] }), policy[s.key] ? 'Switched off' : 'Switched on') // prettier-ignore
              }
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}

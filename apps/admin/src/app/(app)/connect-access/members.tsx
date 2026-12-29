'use client';

import { useState } from 'react';
import { endMembersAction, setMembersAction } from '@/app/connect-access-actions';
import { Card, CardHeader, input } from '@/components/ui';
import { AskReason, Chip, SaveBar, useChange } from '../connect/parts';

/** Always on or always off for the members whose ids are pasted here, alone or as a named group. */
export function AddMembers() {
  const { pending, run } = useChange();
  const [text, setText] = useState('');
  const [group, setGroup] = useState('');
  const [allow, setAllow] = useState(false);
  const [unknown, setUnknown] = useState<string[]>([]);
  const ids = [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
  return (
    <Card>
      <CardHeader
        title="Set single members or a group"
        hint="This wins over every country, member type and rule. A panel that is off stays off, and “always on” does not let a teen in."
      />
      <div className="grid gap-4 px-5 py-4 md:grid-cols-2">
        <label className="block text-[13px] font-medium">
          Member ids, or MADP person ids
          <textarea
            rows={4}
            className={`${input} mt-1 font-mono text-[12.5px]`}
            value={text}
            placeholder="One per line, or separated by commas"
            onChange={(e) => setText(e.target.value)}
          />
          <span className="mt-1 block text-xs font-normal text-fg-3">
            {ids.length} of 1,000 at most at once
          </span>
        </label>
        <div className="grid content-start gap-4">
          <div>
            <p className="mb-2 text-[13px] font-medium">SampConnect is always</p>
            <div className="flex gap-2">
              <Chip on={allow} onClick={() => setAllow(true)}>
                On
              </Chip>
              <Chip on={!allow} onClick={() => setAllow(false)}>
                Off
              </Chip>
            </div>
          </div>
          <label className="block text-[13px] font-medium">
            Name of the group (optional)
            <input
              className={`${input} mt-1`}
              maxLength={60}
              value={group}
              placeholder="For example: Test team"
              onChange={(e) => setGroup(e.target.value)}
            />
          </label>
        </div>
      </div>
      {unknown.length ? (
        <p className="px-5 pb-3 text-[12.5px] text-danger">
          MADP doesn’t know these ids: {unknown.slice(0, 20).join(', ')}
          {unknown.length > 20 ? ` and ${unknown.length - 20} more` : ''}
        </p>
      ) : null}
      <SaveBar
        label="Set now"
        pending={pending}
        changed={ids.length > 0}
        problem={ids.length > 1000 ? 'At most 1,000 at once.' : null}
        onSave={(reason, clear) =>
          run(
            async () => {
              const r = await setMembersAction({ ids, allow, group: group.trim(), reason });
              if (r.ok) setUnknown(r.unknown);
              return r;
            },
            `Set. It is live now.`,
            () => {
              clear();
              setText('');
            },
          )
        }
      />
    </Card>
  );
}

export function EndMembers({ personId, group }: { personId?: string; group?: string }) {
  return (
    <AskReason
      label={group ? 'Remove the group' : 'Remove'}
      done="The general settings decide again"
      work={(reason) =>
        endMembersAction({ personIds: personId ? [personId] : [], group: group ?? '', reason })
      }
    />
  );
}

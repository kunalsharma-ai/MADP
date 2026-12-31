'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LU_LEVELS, type LuEntrySave, type LuLevel } from '@madp/contracts';
import { removeEntryAction, saveEntryAction } from '@/app/language-actions';
import { Card, btn, input } from '@/components/ui';
import { Choose, Field, useDo } from '../../library/lib';
import { SHAPES, tidy } from '../shape';
import { FieldSet, type Lang } from './fields';

/** One entry of any kind. Without a version it is a new one. */
export function EntryEditor({
  start,
  version,
  langs,
  can,
}: {
  start: LuEntrySave;
  version?: number;
  langs: Lang[];
  can: boolean;
}) {
  const [e, setE] = useState(start);
  const router = useRouter();
  const { pending, run } = useDo();
  const set = (p: Partial<LuEntrySave>) => setE((x) => ({ ...x, ...p }));
  const target = langs.find((l) => l.code === e.lang) ?? { code: e.lang, name: e.lang, rtl: false };
  const changed = JSON.stringify(e) !== JSON.stringify(start);
  const level = (v: string) => set({ level: v as LuLevel, ...(e.kind === 'course' ? { key: v } : {}) });
  return (
    <Card>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const body = {
            ...e,
            data: tidy(SHAPES[e.kind], e.data),
            key: e.kind === 'course' ? e.level : e.key,
          };
          run(
            () => saveEntryAction(body, version),
            version ? 'Saved as a draft. Send it to the check when it is ready.' : 'Added as a draft',
            (r) => version || router.push(`/languages/content/${encodeURIComponent(r.id)}`),
          );
        }}
      >
        <fieldset disabled={!can || pending} className="grid gap-5 px-5 py-5">
          {version ? null : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Language that is taught" must>
                <Choose value={e.lang} onChange={(v) => set({ lang: v })}>
                  {langs.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </Choose>
              </Field>
              {e.kind === 'course' ? null : (
                <Field
                  label="Key"
                  must
                  hint="Small letters, digits and dashes. The same meaning has the same key in every language."
                >
                  <input
                    className={input}
                    required
                    maxLength={60}
                    pattern="[a-z0-9]+([.\-][a-z0-9]+)*"
                    value={e.key}
                    onChange={(ev) => set({ key: ev.target.value })}
                  />
                </Field>
              )}
            </div>
          )}
          <FieldSet
            fields={SHAPES[e.kind]}
            value={e.data}
            onChange={(data) => set({ data })}
            about={{ langs, target }}
          />
          <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
            <Field label="Level" must>
              <Choose value={e.level} onChange={level} disabled={!!version && e.kind === 'course'}>
                {Object.entries(LU_LEVELS).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </Choose>
            </Field>
            <Field label="Where it comes from" must>
              <input
                className={input}
                required
                minLength={3}
                maxLength={300}
                value={e.source}
                onChange={(ev) => set({ source: ev.target.value })}
              />
            </Field>
            <Field label="Licence" must>
              <input
                className={input}
                required
                minLength={2}
                maxLength={120}
                value={e.licence}
                onChange={(ev) => set({ licence: ev.target.value })}
              />
            </Field>
          </div>
        </fieldset>
        {can ? (
          <div className="sticky bottom-0 flex items-center justify-end gap-3 rounded-b-2xl border-t border-border bg-surface px-5 py-3">
            {changed ? (
              <button type="button" className={btn.ghost} onClick={() => setE(start)}>
                Undo changes
              </button>
            ) : null}
            <button className={btn.primary} disabled={pending || !changed}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
        ) : null}
      </form>
    </Card>
  );
}

export function RemoveEntry({ id, name }: { id: string; name: string }) {
  const [sure, setSure] = useState(false);
  const router = useRouter();
  const { pending, run } = useDo();
  return sure ? (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/40 p-3">
      <span>Delete “{name}” and its recordings for good?</span>
      <button
        type="button"
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          run(
            () => removeEntryAction(id),
            'Deleted',
            () => router.push('/languages/content'),
          )
        }
      >
        Delete
      </button>
      <button type="button" className={btn.ghost} onClick={() => setSure(false)}>
        Keep it
      </button>
    </div>
  ) : (
    <button type="button" className={`${btn.ghost} w-fit text-danger`} onClick={() => setSure(true)}>
      Delete
    </button>
  );
}

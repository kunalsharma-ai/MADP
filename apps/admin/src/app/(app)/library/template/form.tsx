'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { LIBRARY_ALWAYS, LIBRARY_FIELDS, type LibraryField, type LibraryTemplate } from '@madp/contracts';
import { saveTemplateAction } from '@/app/library-actions';
import { btn, input, pill } from '@/components/ui';
import { Choose, Field, GenreOptions, LangOptions, useDo, type Desk } from '../lib';

export function TemplateForm({
  desk,
  countries,
  can,
}: {
  desk: Desk;
  countries: [string, string][];
  can: boolean;
}) {
  const [t, setT] = useState<LibraryTemplate>(desk.template);
  const { pending, run } = useDo();
  const now = (f: LibraryField) => (t.off.includes(f) ? 'off' : t.must.includes(f) ? 'must' : 'free');
  const put = (f: LibraryField, v: 'must' | 'free' | 'off') => {
    const rest = { must: t.must.filter((x) => x !== f), off: t.off.filter((x) => x !== f) };
    setT({
      ...t,
      must: v === 'must' ? [...rest.must, f] : rest.must,
      off: v === 'off' ? [...rest.off, f] : rest.off,
    });
  };
  const start = (k: keyof LibraryTemplate['start'], v: string) => {
    const { [k]: _, ...rest } = t.start;
    setT({ ...t, start: v ? { ...rest, [k]: v } : rest });
  };
  return (
    <fieldset disabled={!can || pending}>
      <ul className="divide-y divide-border">
        {(Object.keys(LIBRARY_FIELDS) as LibraryField[]).map((f) => (
          <li key={f} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
            <span className="font-medium">{LIBRARY_FIELDS[f]}</span>
            {LIBRARY_ALWAYS.includes(f) ? (
              <span className="flex items-center gap-1.5 text-fg-3">
                <Lock className="size-3.5" aria-hidden /> Always mandatory
              </span>
            ) : f === 'featured' ? (
              <span className="text-fg-3">A switch</span>
            ) : (
              <span role="group" aria-label={LIBRARY_FIELDS[f]} className="flex gap-1.5">
                {(
                  [
                    ['must', 'Mandatory'],
                    ['free', 'Optional'],
                    ['off', 'Not shown'],
                  ] as const
                ).map(([v, name]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={now(f) === v}
                    className={pill(now(f) === v)}
                    onClick={() => put(f, v)}
                  >
                    {name}
                  </button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-3.5 border-t border-border px-5 py-5 sm:grid-cols-2 lg:grid-cols-3">
        <h3 className="text-[13px] font-semibold sm:col-span-2 lg:col-span-3">A new form starts with</h3>
        <Field label="Language">
          <Choose value={t.start.lang ?? ''} onChange={(v) => start('lang', v)}>
            <option value="">Nothing chosen</option>
            <LangOptions langs={desk.langs} />
          </Choose>
        </Field>
        <Field label="Genre">
          <Choose value={t.start.genre ?? ''} onChange={(v) => start('genre', v)}>
            <option value="">Nothing chosen</option>
            <GenreOptions genres={desk.genres} />
          </Choose>
        </Field>
        <Field label="Reading age">
          <Choose value={t.start.age ?? ''} onChange={(v) => start('age', v)}>
            <option value="">General readers</option>
            {desk.ages
              .filter((a) => a.on)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Choose>
        </Field>
        <Field label="Country of origin">
          <Choose value={t.start.country ?? ''} onChange={(v) => start('country', v)}>
            <option value="">Nothing chosen</option>
            {countries.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </Choose>
        </Field>
        <Field label="Publisher">
          <input
            className={input}
            maxLength={160}
            value={t.start.publisher ?? ''}
            onChange={(e) => start('publisher', e.target.value)}
          />
        </Field>
      </div>
      {can ? (
        <div className="border-t border-border px-5 py-4">
          <button
            type="button"
            className={btn.primary}
            disabled={pending || JSON.stringify(t) === JSON.stringify(desk.template)}
            onClick={() => run(() => saveTemplateAction(t), 'Template saved')}
          >
            {pending ? 'Working…' : 'Save the template'}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}

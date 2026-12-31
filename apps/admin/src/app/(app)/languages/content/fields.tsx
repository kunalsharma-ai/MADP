'use client';

import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { LU_KINDS } from '@madp/contracts';
import { btn, input } from '@/components/ui';
import { Choose, Field } from '../../library/lib';
import type { Fields, Shape } from '../shape';

export interface Lang {
  code: string;
  name: string;
  rtl: boolean;
}
type Value = Record<string, unknown>;
type Texts = Record<string, string>;
interface About {
  langs: Lang[];
  /** The language that is taught. */
  target: Lang;
}

/** Draws a form from its shape, however deep: a list of parts with examples in them is the same code. */
export function FieldSet({ fields, value, onChange, about }: { fields: Fields; value: Value; onChange: (v: Value) => void; about: About }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {Object.entries(fields).map(([k, s]) => (
        <One key={k} s={s} v={value[k]} all={value} set={(v, more) => onChange({ ...value, [k]: v, ...more })} about={about} />
      ))}
    </div>
  );
} // prettier-ignore

function One({ s, v, all, set, about }: { s: Shape; v: unknown; all: Value; set: (v: unknown, more?: Value) => void; about: About }) {
  const dir = about.target.rtl ? 'rtl' : 'auto';
  switch (s.t) {
    case 'text':
      return (
        <Field label={s.label} must={s.must} hint={s.hint}>
          <input
            className={input}
            dir={s.target ? dir : undefined}
            lang={s.target ? about.target.code : undefined}
            required={s.must}
            value={(v as string | undefined) ?? ''}
            onChange={(e) => set(e.target.value)}
          />
        </Field>
      );
    case 'langs':
      return <LangTexts s={s} v={(v as Texts | undefined) ?? {}} set={set} langs={about.langs} />;
    case 'pick':
      return (
        <Field label={s.label} must={s.must} hint={s.hint}>
          <Choose required={s.must} value={v === undefined ? '' : String(v)} onChange={(x) => set(x === '' ? undefined : s.num ? Number(x) : x)}>
            <option value="">{s.must ? 'Choose' : 'Not said'}</option>
            {Object.entries(s.of).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </Choose>
        </Field>
      );
    case 'yes':
      return (
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" className="mt-0.5" checked={v === true} onChange={(e) => set(e.target.checked)} />
          <span>
            <b className="font-medium">{s.label}</b>
            {s.hint ? <span className="block text-[12px] text-fg-3">{s.hint}</span> : null}
          </span>
        </label>
      );
    case 'key':
      return (
        <Field label={s.label} hint={`Its key, from ${LU_KINDS[s.kind]}`}>
          <input className={input} value={(v as string | null | undefined) ?? ''} onChange={(e) => set(e.target.value.trim() || null)} />
        </Field>
      );
    case 'keys':
    case 'lines': {
      const list = (v as string[] | undefined) ?? [];
      return (
        <Field label={`${s.label}${list.length ? ` (${list.filter((x) => x.trim()).length})` : ''}`} hint={[s.t === 'keys' ? `Keys from ${LU_KINDS[s.kind]}, one on each line` : '', s.hint].filter(Boolean).join('. ')}>
          <textarea className={input} rows={Math.min(12, Math.max(3, list.length + 1))} dir={s.t === 'lines' ? dir : 'ltr'} value={list.join('\n')} onChange={(e) => set(e.target.value ? e.target.value.split('\n') : [])} />
        </Field>
      );
    }
    case 'pair': {
      const pair = (v as string[] | undefined) ?? ['', ''];
      return (
        <fieldset className="grid content-start gap-2 text-[13px]">
          <legend className="mb-1 font-medium">{s.label}</legend>
          {s.names.map((n, i) => (
            <input key={n} className={input} aria-label={n} placeholder={n} required value={pair[i] ?? ''} onChange={(e) => set(pair.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
        </fieldset>
      );
    }
    case 'answers':
      return <Answers label={s.label} v={(v as (string | Texts)[] | undefined) ?? ['', '']} right={Number(all.right ?? 0)} set={set} langs={about.langs} />;
    case 'obj':
      return (
        <fieldset className="grid gap-3 rounded-2xl border border-border p-4 sm:col-span-2">
          <legend className="px-1 text-[13px] font-semibold">{s.label}</legend>
          <FieldSet fields={Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, optional(f)]))} value={(v as Value | undefined) ?? {}} onChange={set} about={about} />
        </fieldset>
      );
    case 'list':
      return <Rows s={s} v={(v as Value[] | undefined) ?? []} set={set} about={about} />;
  }
} // prettier-ignore
/** An example as a whole may be left out, so its fields don't stop the form; SampConnect says when half is missing. */
const optional = (f: Shape): Shape => ('must' in f ? { ...f, must: false } : f);

function LangTexts({ s, v, set, langs }: { s: Extract<Shape, { t: 'langs' }>; v: Texts; set: (v: Texts) => void; langs: Lang[] }) {
  const [more, setMore] = useState<string[]>([]);
  const shown = [...new Set(['en', 'hi', ...Object.keys(v), ...more])];
  const name = (c: string) => langs.find((l) => l.code === c)?.name ?? c;
  const Box = s.area ? 'textarea' : 'input';
  return (
    <fieldset className={`grid content-start gap-2 text-[13px] ${s.area ? 'sm:col-span-2' : ''}`}>
      <legend className="mb-1 font-medium text-fg">
        {s.label}
        {s.must ? <span className="text-danger"> *</span> : null}
      </legend>
      {shown.map((c) => (
        <label key={c} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-2">
          <span className="pt-2 text-[12px] text-fg-3">{name(c)}</span>
          <Box
            className={input}
            dir="auto"
            lang={c}
            required={s.must && c === 'en'}
            aria-label={`${s.label}, ${name(c)}`}
            value={v[c] ?? ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ ...v, [c]: e.target.value })}
            {...(s.area ? { rows: 3 } : {})}
          />
        </label>
      ))}
      <select
        className={`${btn.ghost} w-fit`}
        aria-label={`Add a language to ${s.label}`}
        value=""
        onChange={(e) => setMore([...more, e.target.value])}
      >
        <option value="">Add a language…</option>
        {langs
          .filter((l) => !shown.includes(l.code))
          .map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
      </select>
      {s.hint ? <span className="text-[12px] text-fg-3">{s.hint}</span> : null}
    </fieldset>
  );
} // prettier-ignore

/** An answer is a text in the language that is taught, or a meaning in each learner's language. */
function Answers({ label, v, right, set, langs }: { label: string; v: (string | Texts)[]; right: number; set: (v: unknown, more?: Value) => void; langs: Lang[] }) {
  const name = useId();
  const put = (i: number, x: string | Texts) => set(v.map((o, j) => (j === i ? x : o)), { right });
  return (
    <fieldset className="grid gap-2 text-[13px] sm:col-span-2">
      <legend className="mb-1 font-medium">{label}: mark the right one</legend>
      {v.map((o, i) => (
        <div key={i} className="flex items-start gap-2">
          <input type="radio" name={name} className="mt-3" aria-label={`Answer ${i + 1} is right`} checked={right === i} onChange={() => set(v, { right: i })} />
          <div className="min-w-0 flex-1">
            {typeof o === 'string' ? (
              <input className={input} dir="auto" required aria-label={`Answer ${i + 1}`} value={o} onChange={(e) => put(i, e.target.value)} />
            ) : (
              <LangTexts s={{ t: 'langs', label: `Answer ${i + 1}`, must: true }} v={o} set={(x) => put(i, x)} langs={langs} />
            )}
          </div>
          <button type="button" className={btn.ghost} onClick={() => put(i, typeof o === 'string' ? { en: o } : (o.en ?? ''))}>
            {typeof o === 'string' ? 'As a meaning' : 'As one text'}
          </button>
          <button type="button" className={btn.ghost} aria-label={`Remove answer ${i + 1}`} disabled={v.length <= 2} onClick={() => set(v.filter((_, j) => j !== i), { right: right === i ? 0 : right > i ? right - 1 : right })}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      {v.length < 5 ? (
        <button type="button" className={`${btn.ghost} w-fit`} onClick={() => set([...v, ''], { right })}>
          <Plus className="size-4" aria-hidden /> Add an answer
        </button>
      ) : null}
    </fieldset>
  );
} // prettier-ignore

function Rows({ s, v, set, about }: { s: Extract<Shape, { t: 'list' }>; v: Value[]; set: (v: Value[]) => void; about: About }) {
  const swap = (i: number, j: number) => {
    const l = [...v];
    [l[i], l[j]] = [l[j]!, l[i]!];
    set(l);
  };
  return (
    <fieldset className="grid gap-3 sm:col-span-2">
      <legend className="mb-1 text-[13px] font-semibold">
        {s.label} {v.length ? <span className="num text-fg-3">{v.length}</span> : null}
        {s.hint ? <span className="ml-2 text-[12px] font-normal text-fg-3">{s.hint}</span> : null}
      </legend>
      {v.map((x, i) => (
        <div key={i} className="grid gap-3 rounded-2xl border border-border p-4">
          <div className="flex items-center gap-1 text-[12px] font-semibold text-fg-3">
            <span className="mr-auto first-letter:uppercase">
              {s.one} {i + 1}
            </span>
            <button type="button" className={btn.ghost} aria-label={`Move ${s.one} ${i + 1} up`} disabled={!i} onClick={() => swap(i, i - 1)}>
              <ArrowUp className="size-4" aria-hidden />
            </button>
            <button type="button" className={btn.ghost} aria-label={`Move ${s.one} ${i + 1} down`} disabled={i === v.length - 1} onClick={() => swap(i, i + 1)}>
              <ArrowDown className="size-4" aria-hidden />
            </button>
            <button type="button" className={btn.ghost} aria-label={`Remove ${s.one} ${i + 1}`} onClick={() => set(v.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
          <FieldSet fields={s.fields} value={x} onChange={(n) => set(v.map((o, j) => (j === i ? n : o)))} about={about} />
        </div>
      ))}
      <button type="button" className={`${btn.secondary} w-fit`} onClick={() => set([...v, {}])}>
        <Plus className="size-4" aria-hidden /> Add a {s.one}
      </button>
    </fieldset>
  );
} // prettier-ignore

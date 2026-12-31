'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LU_ART, LU_REGIONS, type LuDeskLanguage, type LuLanguageSave } from '@madp/contracts';
import { saveLanguageAction } from '@/app/language-actions';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, Table, btn, fmt, input } from '@/components/ui';
import { Choose, Field, useDo, type Can } from '../../library/lib';

const EMPTY: LuLanguageSave = {
  code: '',
  name: '',
  native: '',
  hello: '',
  rtl: false,
  region: 'more',
  voice: '',
  script: 'Latin',
  keys: '',
  art: 'flagglobe',
  color: '#1746b8',
  hidden: false,
  order: 500,
};
const plain = (l: LuDeskLanguage): LuLanguageSave =>
  Object.fromEntries(Object.keys(EMPTY).map((k) => [k, l[k as keyof LuLanguageSave]])) as LuLanguageSave;

export function LanguageList({ rows, can }: { rows: LuDeskLanguage[]; can: Can }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<LuLanguageSave | null>(null);
  const [isNew, setNew] = useState(false);
  const find = q.trim().toLowerCase();
  const shown = rows.filter((l) => !find || [l.code, l.name, l.native].some((x) => x.toLowerCase().includes(find))); // prettier-ignore
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <input
          type="search"
          className={`${input} max-w-xs`}
          aria-label="Find a language"
          placeholder="Find a language"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {can.create ? (
          <button
            type="button"
            className={btn.primary}
            onClick={() => {
              setNew(true);
              setOpen(EMPTY);
            }}
          >
            Add a language
          </button>
        ) : null}
      </div>
      <Table head={['Language', 'Region', 'Members see', 'Published', 'Asked for', 'Learners', '']}>
        {shown.map((l) => (
          <tr key={l.code}>
            <td className="px-5 py-3">
              <b dir="auto">{l.native}</b> <span className="text-fg-3">{l.name}</span>{' '}
              <span className="text-[12px] text-fg-3">{l.code}</span>
            </td>
            <td className="px-5 py-3">{LU_REGIONS[l.region]}</td>
            <td className="px-5 py-3">
              {l.hidden ? (
                <Badge>Hidden</Badge>
              ) : l.counts.live ? (
                <Badge tone="teal">Can be learned</Badge>
              ) : (
                <Badge tone="warn">Can be asked for</Badge>
              )}
            </td>
            <td className="num px-5 py-3">{fmt(l.counts.live)}</td>
            <td className="num px-5 py-3">{fmt(l.votes)}</td>
            <td className="num px-5 py-3">{fmt(l.learners)}</td>
            <td className="px-5 py-3 text-right whitespace-nowrap">
              <Link className={btn.ghost} href={`/languages/content?lang=${l.code}`}>
                Lessons & words
              </Link>
              {can.edit ? (
                <button
                  type="button"
                  className={btn.ghost}
                  aria-label={`Change ${l.name}`}
                  onClick={() => {
                    setNew(false);
                    setOpen(plain(l));
                  }}
                >
                  Change
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      {open ? <LanguageForm start={open} isNew={isNew} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

function LanguageForm({
  start,
  isNew,
  onClose,
}: {
  start: LuLanguageSave;
  isNew: boolean;
  onClose: () => void;
}) {
  const [l, setL] = useState(start);
  const { pending, run } = useDo();
  const set = (p: Partial<LuLanguageSave>) => setL((x) => ({ ...x, ...p }));
  const text = (k: 'code' | 'name' | 'native' | 'hello' | 'voice' | 'script' | 'keys', label: string, hint?: string, must = true) => (
    <Field label={label} must={must} hint={hint}>
      <input
        className={input}
        dir="auto"
        required={must}
        disabled={k === 'code' && !isNew}
        value={l[k]}
        onChange={(e) => set({ [k]: e.target.value })}
      />
    </Field>
  ); // prettier-ignore
  return (
    <SmallModal title={isNew ? 'Add a language' : `Change ${start.name}`} onClose={onClose} wide>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveLanguageAction(l, isNew), 'Language saved', onClose);
        }}
      >
        {text('name', 'Name in English')}
        {text('native', 'Its own name')}
        {text('code', 'Code', 'Such as fr or pt-BR. It can’t be changed later.')}
        {text('hello', 'A greeting')}
        {text('voice', 'Voice', 'What a device is asked for, such as fr-FR')}
        {text('script', 'Letters', 'Such as Latin, Devanagari or Arabic')}
        {text('keys', 'Letters hard to type', 'Offered below a writing task', false)}
        <Field label="Region">
          <Choose value={l.region} onChange={(v) => set({ region: v as LuLanguageSave['region'] })}>
            {Object.entries(LU_REGIONS).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </Choose>
        </Field>
        <Field label="Picture">
          <Choose value={l.art ?? 'flagglobe'} onChange={(v) => set({ art: v })}>
            {LU_ART.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Choose>
        </Field>
        <Field label="Colour of its card">
          <input
            type="color"
            className="h-10 w-20"
            value={l.color}
            onChange={(e) => set({ color: e.target.value })}
          />{' '}
          {/* prettier-ignore */}
        </Field>
        <Field label="Place in the list" hint="A small number comes first">
          <input
            type="number"
            min={0}
            max={999}
            className={input}
            value={l.order}
            onChange={(e) => set({ order: Number(e.target.value) || 0 })}
          />
        </Field>
        <div className="grid content-center gap-2 text-[13px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={l.rtl} onChange={(e) => set({ rtl: e.target.checked })} /> Written
            from right to left
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={l.hidden} onChange={(e) => set({ hidden: e.target.checked })} />{' '}
            Hidden from members
          </label>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className={btn.ghost} onClick={onClose}>
            Cancel
          </button>
          <button className={btn.primary} disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </SmallModal>
  );
}

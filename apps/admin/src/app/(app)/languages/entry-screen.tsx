import Link from 'next/link';
import { CircleAlert } from 'lucide-react';
import { LU_LEVELS, type LuEntry } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, CardHeader, PageHeader, btn, fmtDate } from '@/components/ui';
import { EYEBROW, canIn, loadDesk } from './load';
import { StateBadge } from './parts';
import { kindName } from './shape';
import { StepBar } from './step-bar';
import { EntryEditor, RemoveEntry } from './content/editor';
import { Voices } from './content/voices';

/** What it is called, for the title: its text, or its title in English. */
const nameOf = (e: LuEntry) => {
  const d = e.data as { text?: unknown; title?: { en?: string }; mean?: { en?: string } };
  return (typeof d.text === 'string' && d.text) || d.title?.en || d.mean?.en || e.key;
};

/** One entry. `path`: Lessons & words, or Checking, which is a right of its own. */
export async function EntryScreen({ path, params }: { path: string; params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  const [e, desk, can, check] = await Promise.all([
    api<LuEntry>(`/languages/entries/${encodeURIComponent(id)}`),
    loadDesk(),
    canIn('language_universe'),
    canIn('language_review'),
  ]);
  const lang = desk.languages.find((l) => l.code === e.lang);
  const facts: [string, string | null, string | null][] = [
    ['Written by', e.by, e.updatedAt],
    ['Checked by', e.checkedBy, e.checkedAt],
    ['Published by', e.publishedBy, e.publishedAt],
  ];
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={nameOf(e)}
        description={`${kindName(e.kind)} · ${lang?.name ?? e.lang} · ${LU_LEVELS[e.level]}`}
        actions={
          <>
            {e.kind === 'lesson' ? (
              <Link className={btn.secondary} href={`${path}?lang=${e.lang}&lesson=${e.key}`}>
                All it teaches
              </Link>
            ) : null}
            <Link className={btn.secondary} href={`${path}?lang=${e.lang}&kind=${e.kind}`}>
              All entries
            </Link>
          </>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <EntryEditor
          key={e.version}
          langs={desk.languages.map((l) => ({ code: l.code, name: l.name, rtl: l.rtl }))}
          can={can.edit}
          version={e.version}
          start={{ lang: e.lang, kind: e.kind, key: e.key, level: e.level, data: e.data, source: e.source, licence: e.licence }} // prettier-ignore
        />
        <div className="grid gap-5 xl:sticky xl:top-4">
          <Card>
            <CardHeader title="Where it is" action={<StateBadge e={e} />} />
            <div className="grid gap-3 px-5 py-4 text-[13px]">
              {e.note ? <p className="text-warn">Sent back: {e.note}</p> : null}
              {e.issues.map((i) => (
                <p key={i.text} className={`flex gap-1.5 ${i.stop ? 'text-danger' : 'text-warn'}`}>
                  <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
                  <span>
                    {i.text}
                    {i.stop ? '. It can’t go to the check like this.' : ''}
                  </span>
                </p>
              ))}
              <dl className="grid gap-1.5">
                {facts.map(([label, who, at]) =>
                  who ? (
                    <div key={label} className="flex flex-wrap justify-between gap-x-3">
                      <dt className="text-fg-3">{label}</dt>
                      <dd>
                        {who} <span className="text-fg-3">{fmtDate(at)}</span>
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <StepBar rows={[e]} can={{ ...can, check: check.manage }} />
              <p className="text-[12px] text-fg-3">
                Whoever approved it can’t publish it: two people look at everything members learn.
              </p>
              {can.delete && !e.live ? <RemoveEntry id={e.id} name={nameOf(e)} /> : null}
            </div>
          </Card>
          {e.kind === 'word' || e.kind === 'sentence' ? (
            <Voices id={e.id} rows={e.audio} add={can.create || can.edit || check.manage} check={check.manage} drop={can.delete || check.manage} /> // prettier-ignore
          ) : null}
        </div>
      </div>
    </>
  );
}

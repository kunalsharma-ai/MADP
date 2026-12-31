'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LU_PACK, type LuImported, type LuLevel } from '@madp/contracts';
import { importAction } from '@/app/language-actions';
import { RequestDownloadButton } from '@/components/download-request';
import { Card, CardHeader, btn, fmt, input } from '@/components/ui';
import { SHEET_COLUMNS, piecesOf, readPack, readSheet, type LanguageFile } from '@/lib/language-files';
import { Choose, Drop, Field, Progress } from '../../library/lib';
import { parseCsvText } from '../../networks/model';

type Options = [string, string][];
const Options = ({ of }: { of: Options }) => of.map(([k, n]) => <option key={k} value={k}>{n}</option>); // prettier-ignore

export function ImportFile({ langs, levels }: { langs: Options; levels: Options }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState({ lang: langs[0]?.[0] ?? 'en', level: 'a1' as LuLevel, source: '', licence: '' }); // prettier-ignore
  const [read, setRead] = useState<LanguageFile | null>(null);
  const [seen, setSeen] = useState<LuImported | null>(null);
  const [added, setAdded] = useState(false);
  const [at, setAt] = useState<{ done: number; of: number } | null>(null);
  const [error, setError] = useState('');
  const isSheet = !!file && /\.csv$/i.test(file.name);

  const reset = (f: File | null) => {
    setFile(f);
    setRead(null);
    setSeen(null);
    setAdded(false);
    setError('');
  };
  /** Every piece in turn, first only as a look: `dry` changes nothing. */
  const run = async (f: LanguageFile, dry: boolean) => {
    const pieces = piecesOf(f.entries);
    const sum: LuImported = { added: 0, changed: 0, same: 0, wrong: [] };
    try {
      for (const [i, p] of pieces.entries()) {
        setAt({ done: i, of: pieces.length });
        const r = await importAction({
          format: LU_PACK,
          dry,
          languages: f.languages,
          entries: p.entries,
        });
        if (!r.ok) throw new Error(r.error);
        sum.added += r.data.added;
        sum.changed += r.data.changed;
        sum.same += r.data.same;
        sum.wrong.push(...r.data.wrong.map((w) => ({ ...w, at: w.at + p.from })));
        // what is in stays in, also when a later piece fails
        setSeen({ ...sum });
      }
      if (!dry) {
        setAdded(true);
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The file was not sent');
    } finally {
      setAt(null);
    }
  };
  const look = async () => {
    setError('');
    setSeen(null);
    try {
      const text = await file!.text();
      const f = isSheet ? readSheet(parseCsvText(text), sheet) : readPack(text);
      if (!f.entries.length) throw new Error('There is nothing in this file');
      setRead(f);
      await run(f, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file can’t be read');
    }
  };
  return (
    <Card>
      <CardHeader title="Import" hint="First only a look: you see what would change before anything does" />
      <div className="grid gap-4 px-5 py-4 text-[13px]">
        <Drop
          label="Choose a file"
          hint="A course (JSON), or a sheet of words and sentences (CSV)"
          accept=".json,.csv"
          files={file ? [file] : []}
          onFiles={(f) => reset(f[0] ?? null)}
          disabled={!!at}
        />
        {isSheet ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Language" must>
              <Choose value={sheet.lang} onChange={(lang) => setSheet({ ...sheet, lang })}>
                <Options of={langs} />
              </Choose>
            </Field>
            <Field label="Level" must>
              <Choose value={sheet.level} onChange={(l) => setSheet({ ...sheet, level: l as LuLevel })}>
                <Options of={levels} />
              </Choose>
            </Field>
            {(['source', 'licence'] as const).map((k) => (
              <Field key={k} label={k === 'source' ? 'Where it comes from' : 'Licence'} must>
                <input
                  className={input}
                  value={sheet[k]}
                  onChange={(e) => setSheet({ ...sheet, [k]: e.target.value })}
                />
              </Field>
            ))}
          </div>
        ) : null}
        {file && !added ? (
          <button
            type="button"
            className={`${btn.secondary} w-fit`}
            disabled={
              !!at || (isSheet && (sheet.source.trim().length < 3 || sheet.licence.trim().length < 2))
            }
            onClick={() => void look()}
          >
            Look what it would change
          </button>
        ) : null}
        {at ? <Progress done={at.done} of={at.of} label="Reading the file" /> : null}
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
        {seen ? (
          <div className="grid gap-3 rounded-2xl border border-border p-4" aria-live="polite">
            <p className="font-semibold">
              {added ? 'Done' : 'It would'}: {fmt(seen.added)} new, {fmt(seen.changed)} changed,{' '}
              {fmt(seen.same)} the same
              {seen.wrong.length ? `, ${fmt(seen.wrong.length)} refused` : ''}
            </p>
            {seen.wrong.length ? (
              <ul className="grid max-h-60 gap-1 overflow-auto text-warn">
                {seen.wrong.slice(0, 100).map((w) => (
                  <li key={w.at}>
                    {isSheet ? `Row ${w.at + 2}` : `Entry ${w.at + 1}`} ({w.id}): {w.why}
                  </li>
                ))}
              </ul>
            ) : null}
            {!added && !at && read && seen.added + seen.changed ? (
              <button type="button" className={`${btn.primary} w-fit`} onClick={() => void run(read, false)}>
                Import as drafts
              </button>
            ) : null}
          </div>
        ) : null}
        <details className="text-fg-2">
          <summary className="cursor-pointer font-medium">Columns of a sheet</summary>
          <p className="mt-2 break-words font-mono text-[12px]">{SHEET_COLUMNS.join(', ')}</p>
          <p className="mt-2 text-fg-3">
            Only key and text are always needed, and a word needs type, topic and mean_en too. Kind is word or
            sentence. For another language of the learners add a column such as mean_fr or sound_fr. Several
            other spellings in “also” have a semicolon between them.
          </p>
        </details>
      </div>
    </Card>
  );
}

export function ExportCourse({ langs, levels }: { langs: Options; levels: Options }) {
  const [lang, setLang] = useState(langs[0]?.[0] ?? '');
  const [level, setLevel] = useState('');
  return (
    <Card>
      <CardHeader
        title="Export"
        hint="Everything of a language as one file, to keep, to correct or to translate"
      />
      <div className="grid gap-4 px-5 py-4 text-[13px]">
        {langs.length ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Language">
                <Choose value={lang} onChange={setLang}>
                  <Options of={langs} />
                </Choose>
              </Field>
              <Field label="Level">
                <Choose value={level} onChange={setLevel}>
                  <option value="">Every level</option>
                  <Options of={levels} />
                </Choose>
              </Field>
            </div>
            <div>
              <RequestDownloadButton
                className={btn.primary}
                title="The whole course with its sources, without recordings"
                payload={() => ({ target: 'languages', lang, ...(level ? { level } : {}) })}
              >
                Ask for the file
              </RequestDownloadButton>
            </div>
            <p className="text-fg-3">A second admin approves every download first.</p>
          </>
        ) : (
          <p className="text-fg-3">There is no course yet.</p>
        )}
      </div>
    </Card>
  );
}

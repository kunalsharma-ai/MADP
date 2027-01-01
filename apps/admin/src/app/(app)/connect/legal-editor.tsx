'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CL_DOCS,
  CL_LANGS,
  CL_MAX,
  CL_WORDS,
  ClTexts,
  type ClAdmin,
  type ClDoc,
  type ClDocId,
  type ClLang,
  type ClLive,
  type ClWordId,
} from '@madp/contracts';
import {
  discardLegalAction,
  legalVersionAction,
  publishLegalAction,
  saveLegalAction,
} from '@/app/connect-actions';
import { SmallModal } from '@/components/small-modal';
import { Badge, Card, CardHeader, btn, fmtDate, input, pill } from '@/components/ui';
import { useChange } from './parts';

type Part = ClDocId | 'words';
const PARTS: Record<Part, string> = { ...CL_DOCS, words: 'Words beside the box' };
const LANGS = Object.keys(CL_LANGS) as ClLang[];
const DOCS = Object.keys(CL_DOCS) as ClDocId[];
const WORDS = Object.keys(CL_WORDS) as ClWordId[];
const label = 'mb-1 block text-[12.5px] font-medium text-fg-2';
const when = (v: { publishedAt: string | null }) =>
  v.publishedAt ? `published ${fmtDate(v.publishedAt)}` : 'came with SampConnect';

/** The first thing that stops this text from being saved, and where it stands. */
function problemOf(texts: ClTexts): string | null {
  const issue = ClTexts.safeParse(texts).error?.issues[0];
  if (!issue) return null;
  const [lang, part, a, b, c, d] = issue.path as [ClLang, ClDocId | 'consent', ...(string | number)[]];
  const where =
    part === 'consent'
      ? CL_WORDS[a as ClWordId].label
      : [
          CL_DOCS[part],
          a === 'sections' ? `section ${Number(b ?? 0) + 1}` : a,
          c === 'points' && d !== undefined ? `point ${Number(d) + 1}` : '',
        ]
          .filter(Boolean)
          .join(', ');
  return `${CL_LANGS[lang]}, ${where}: ${issue.message}`;
}

/** Documents whose two languages no longer have the same sections and points. */
const uneven = (t: ClTexts) =>
  DOCS.filter((d) => {
    const shape = (l: ClLang) => t[l][d].sections.map((s) => s.points.length).join();
    return shape('en') !== shape('hinglish');
  });

export function LegalEditor({ data, ro }: { data: ClAdmin; ro: boolean }) {
  const { pending, run } = useChange();
  const saved = data.draft?.texts ?? data.live.texts;
  const [texts, setTexts] = useState(saved);
  // The draft this text was made from. Somebody else's newer draft is refused, never overwritten.
  const [rev, setRev] = useState(data.draft?.rev ?? 0);
  const [lang, setLang] = useState<ClLang>('en');
  const [part, setPart] = useState<Part>('terms');
  const [ask, setAsk] = useState<'publish' | 'discard' | null>(null);
  const [note, setNote] = useState('');
  const [old, setOld] = useState<ClLive | null>(null);

  const changed = JSON.stringify(texts) !== JSON.stringify(saved);
  const newer = (data.draft?.rev ?? 0) !== rev;
  const problem = problemOf(texts);
  const odd = uneven(texts);

  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  const load = (d: ClAdmin) => {
    setTexts(d.draft?.texts ?? d.live.texts);
    setRev(d.draft?.rev ?? 0);
  };
  const setDoc = (d: ClDocId, doc: ClDoc) => setTexts((t) => ({ ...t, [lang]: { ...t[lang], [d]: doc } }));
  const setWord = (id: ClWordId, v: string) =>
    setTexts((t) => ({ ...t, [lang]: { ...t[lang], consent: { ...t[lang].consent, [id]: v } } }));

  const save = () =>
    run(async () => {
      const r = await saveLegalAction({ texts, rev });
      if (r.ok) load(r);
      return r;
    }, 'Draft saved. People still see the published text.');

  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader
          title={`Version ${data.live.version} is live`}
          hint={
            data.draft
              ? `${when(data.live)}. A draft is waiting, saved ${fmtDate(data.draft.savedAt)}: nobody outside MADP sees it.`
              : `${when(data.live)}. What you write here is a draft until you publish it.`
          }
          action={
            ro ? undefined : (
              <div className="flex flex-wrap justify-end gap-2">
                {data.draft ? (
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={pending}
                    onClick={() => setAsk('discard')}
                  >
                    Discard draft
                  </button>
                ) : null}
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={pending || !changed || Boolean(problem) || newer}
                  onClick={save}
                >
                  {pending ? 'Working…' : 'Save draft'}
                </button>
                <button
                  type="button"
                  className={btn.primary}
                  disabled={pending || changed || !data.draft || newer}
                  title={changed ? 'Save the draft first' : undefined}
                  onClick={() => setAsk('publish')}
                >
                  Publish…
                </button>
              </div>
            )
          }
        />
        <div className="grid gap-2 px-5 pb-4 text-[13px]" aria-live="polite">
          <p className="text-fg-2">
            The words describe what SampConnect does. Changing them here does not change the software: who may
            send offers, for example, stays as it is.
          </p>
          {newer ? (
            <p className="flex flex-wrap items-center gap-2 font-medium text-danger" role="alert">
              Somebody else saved or published in the meantime.
              <button type="button" className={btn.secondary} onClick={() => load(data)}>
                Load theirs (your unsaved changes go)
              </button>
            </p>
          ) : null}
          {problem ? <p className="font-medium text-danger">{problem}</p> : null}
          {odd.length ? (
            <p className="font-medium text-warn">
              English and Hinglish have different sections or points in{' '}
              {odd.map((d) => CL_DOCS[d]).join(', ')}. Check that both say the same.
            </p>
          ) : null}
          {changed && !ro ? <p className="text-fg-3">You have unsaved changes.</p> : null}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          {(Object.keys(PARTS) as Part[]).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === part}
              className={pill(p === part)}
              onClick={() => setPart(p)}
            >
              {PARTS[p]}
            </button>
          ))}
          <div className="flex gap-2 sm:ml-auto" role="group" aria-label="Language">
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === lang}
                className={pill(l === lang)}
                onClick={() => setLang(l)}
              >
                {CL_LANGS[l]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-6 border-t border-border px-5 py-5 xl:grid-cols-2">
          <fieldset disabled={ro || pending} className="min-w-0" data-testid="legal-form">
            <legend className="sr-only">
              {PARTS[part]}, {CL_LANGS[lang]}
            </legend>
            {part === 'words' ? (
              <div className="grid gap-4">
                {WORDS.map((id) => {
                  const w = CL_WORDS[id];
                  return (
                    <Field
                      key={id}
                      name={w.label}
                      max={w.max}
                      value={texts[lang].consent[id]}
                      onChange={(v) => setWord(id, v)}
                      hint={
                        w.places.length
                          ? `Keep ${w.places.join(' ')}: ${w.places.length > 1 ? 'they become the links' : 'the name of the app goes there'}.`
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <DocForm key={`${part}-${lang}`} doc={texts[lang][part]} onChange={(d) => setDoc(part, d)} />
            )}
          </fieldset>
          <div className="min-w-0">
            <p className={label}>How people see it</p>
            <div
              className="rounded-2xl border border-border bg-surface-2 p-5 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-7rem)] xl:overflow-y-auto"
              data-testid="legal-preview"
            >
              {part === 'words' ? (
                <WordsView texts={texts} lang={lang} />
              ) : (
                <DocView doc={texts[lang][part]} />
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Versions"
          hint="A published version is never changed or deleted, so you can always look up what somebody accepted. Who published it is in the audit log."
        />
        <ul className="divide-y divide-border border-t border-border">
          {data.versions.map((v) => (
            <li key={v.version} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[13px]">
              <span className="font-semibold">Version {v.version}</span>
              {v.version === data.live.version ? <Badge tone="teal">Live</Badge> : null}
              <span className="text-fg-3">{when(v)}</span>
              <span className="min-w-0 flex-1 break-words text-fg-2">{v.note}</span>
              <button
                type="button"
                className={btn.ghost}
                disabled={pending}
                onClick={async () => {
                  const r = await legalVersionAction(v.version);
                  if (r.ok) setOld(r);
                  else toast.error(r.error);
                }}
              >
                <Eye className="size-4" aria-hidden /> Look
              </button>
            </li>
          ))}
        </ul>
      </Card>

      {old ? (
        <SmallModal
          title={`Version ${old.version}, ${PARTS[part]}, ${CL_LANGS[lang]}`}
          wide
          onClose={() => setOld(null)}
        >
          <div className="max-h-[60dvh] overflow-y-auto pr-2">
            {part === 'words' ? (
              <WordsView texts={old.texts} lang={lang} />
            ) : (
              <DocView doc={old.texts[lang][part]} />
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {ro ? null : (
              <button
                type="button"
                className={btn.secondary}
                onClick={() => {
                  setTexts(old.texts);
                  setOld(null);
                }}
              >
                Put all of version {old.version} in the editor
              </button>
            )}
            <button type="button" className={btn.ghost} onClick={() => setOld(null)}>
              Close
            </button>
            {changed && !ro ? (
              <span className="text-[12.5px] text-fg-3">This replaces your unsaved changes.</span>
            ) : null}
          </div>
        </SmallModal>
      ) : null}

      {ask === 'publish' ? (
        <SmallModal title={`Publish version ${data.live.version + 1}?`} onClose={() => setAsk(null)}>
          <p className="text-[13.5px] text-fg-2">
            Within a few minutes it is on the sign-up and sign-in pages of SampConnect and SampTrek, and on
            the terms page. New people accept this version. People who already have an account are not asked
            again.
          </p>
          <label className="mt-3 block">
            <span className={label}>What changed (kept with the version)</span>
            <input className={input} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={btn.primary}
              disabled={pending || note.trim().length < 5}
              onClick={() =>
                run(
                  async () => {
                    const r = await publishLegalAction({ rev, note: note.trim() });
                    if (r.ok) load(r);
                    return r;
                  },
                  'Published',
                  () => {
                    setAsk(null);
                    setNote('');
                  },
                )
              }
            >
              {pending ? 'Publishing…' : 'Publish'}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setAsk(null)}>
              Not yet
            </button>
          </div>
        </SmallModal>
      ) : null}
      {ask === 'discard' ? (
        <SmallModal title="Discard the draft?" onClose={() => setAsk(null)}>
          <p className="text-[13.5px] text-fg-2">
            The draft and your unsaved changes are gone for good. The live text stays as it is.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={`${btn.secondary} text-danger`}
              disabled={pending}
              onClick={() =>
                run(
                  async () => {
                    const r = await discardLegalAction();
                    if (r.ok) load(r);
                    return r;
                  },
                  'Discarded',
                  () => setAsk(null),
                )
              }
            >
              {pending ? 'Working…' : 'Yes, discard'}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setAsk(null)}>
              Keep
            </button>
          </div>
        </SmallModal>
      ) : null}
    </div>
  );
}

function Field({
  name,
  value,
  max,
  onChange,
  hint,
  short,
  action,
}: {
  name: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
  hint?: string;
  short?: boolean;
  action?: ReactNode;
}) {
  const shared = { value, maxLength: max, 'aria-label': name };
  return (
    <div>
      <div className="flex items-end justify-between gap-2">
        <span className={label}>{name}</span>
        {action}
      </div>
      {short ? (
        <input className={input} {...shared} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <textarea
          className={`${input} field-sizing-content min-h-16`}
          {...shared}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint ? <p className="mt-1 text-[12px] text-fg-3">{hint}</p> : null}
    </div>
  );
}

const swap = <T,>(list: T[], a: number, b: number): T[] =>
  list.map((x, i) => (i === a ? list[b]! : i === b ? list[a]! : x));
const without = <T,>(list: T[], at: number): T[] => list.filter((_, i) => i !== at);

/** Move up, move down, remove. The last one of a list stays. */
function RowTools<T>({
  list,
  at,
  what,
  set,
}: {
  list: T[];
  at: number;
  what: string;
  set: (l: T[]) => void;
}) {
  const one = `${btn.ghost} px-1.5 disabled:opacity-35`;
  return (
    <span className="flex shrink-0">
      <button
        type="button"
        className={one}
        disabled={!at}
        aria-label={`Move ${what} up`}
        onClick={() => set(swap(list, at, at - 1))}
      >
        <ArrowUp className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        className={one}
        disabled={at === list.length - 1}
        aria-label={`Move ${what} down`}
        onClick={() => set(swap(list, at, at + 1))}
      >
        <ArrowDown className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        className={one}
        disabled={list.length === 1}
        aria-label={`Remove ${what}`}
        onClick={() => set(without(list, at))}
      >
        <Trash2 className="size-4 text-danger" aria-hidden />
      </button>
    </span>
  );
}

function DocForm({ doc, onChange }: { doc: ClDoc; onChange: (d: ClDoc) => void }) {
  type Section = ClDoc['sections'][number];
  const setSections = (sections: Section[]) => onChange({ ...doc, sections });
  const setSection = (at: number, s: Section) => setSections(doc.sections.map((x, i) => (i === at ? s : x)));
  return (
    <div className="grid gap-4">
      <Field
        name="Title"
        short
        max={CL_MAX.title}
        value={doc.title}
        onChange={(title) => onChange({ ...doc, title })}
      />
      <Field
        name="First words"
        max={CL_MAX.intro}
        value={doc.intro}
        onChange={(intro) => onChange({ ...doc, intro })}
      />
      {doc.sections.map((s, i) => {
        const setPoints = (points: string[]) => setSection(i, { ...s, points });
        return (
          <section
            key={i}
            className="grid gap-3 rounded-xl bg-surface-2 p-4"
            aria-label={`Section ${i + 1}`}
            data-testid="legal-section"
          >
            <Field
              name={`Section ${i + 1}`}
              short
              max={CL_MAX.heading}
              value={s.title}
              onChange={(title) => setSection(i, { ...s, title })}
              action={<RowTools list={doc.sections} at={i} what={`section ${i + 1}`} set={setSections} />}
            />
            {s.points.map((p, j) => (
              <Field
                key={j}
                name={`Point ${j + 1}`}
                max={CL_MAX.point}
                value={p}
                onChange={(v) => setPoints(s.points.map((x, k) => (k === j ? v : x)))}
                action={
                  <RowTools
                    list={s.points}
                    at={j}
                    what={`point ${j + 1} of section ${i + 1}`}
                    set={setPoints}
                  />
                }
              />
            ))}
            {s.points.length < CL_MAX.points ? (
              <button
                type="button"
                className={`${btn.ghost} justify-self-start`}
                onClick={() => setPoints([...s.points, ''])}
              >
                <Plus className="size-4" aria-hidden /> Add a point
              </button>
            ) : null}
          </section>
        );
      })}
      {doc.sections.length < CL_MAX.sections ? (
        <button
          type="button"
          className={`${btn.secondary} justify-self-start`}
          onClick={() => setSections([...doc.sections, { title: '', points: [''] }])}
        >
          <Plus className="size-4" aria-hidden /> Add a section
        </button>
      ) : null}
    </div>
  );
}

function DocView({ doc }: { doc: ClDoc }) {
  return (
    <article className="grid gap-4 break-words text-[13.5px]">
      <header>
        <h3 className="text-lg font-semibold">{doc.title}</h3>
        <p className="mt-1 text-fg-2">{doc.intro}</p>
      </header>
      {doc.sections.map((s, i) => (
        <section key={i}>
          <h4 className="font-semibold">{s.title}</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-fg-2">
            {s.points.map((p, j) => (
              <li key={j}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}

function WordsView({ texts, lang }: { texts: ClTexts; lang: ClLang }) {
  const t = texts[lang];
  const linked = (s: string) =>
    s.split(/\{(terms|offers|privacy)\}/).map((x, i) =>
      i % 2 ? (
        <span key={i} className="font-semibold text-accent underline">
          {t[x as ClDocId].title}
        </span>
      ) : (
        x
      ),
    );
  const box = (title: string, agree: string, under: string) => (
    <section>
      <h4 className="mb-2 font-semibold">{title}</h4>
      <div className="rounded-xl border border-border bg-surface p-4">
        <p className="flex gap-2.5">
          <span className="mt-0.5 size-4 shrink-0 rounded border border-fg-3" aria-hidden />
          <span className="min-w-0">{linked(agree)}</span>
        </p>
        <p className="mt-2 pl-[26px] text-[12.5px] text-fg-3">{under}</p>
      </div>
    </section>
  );
  const foot = (title: string, words: string) => (
    <section>
      <h4 className="mb-2 font-semibold">{title}</h4>
      <div className="rounded-xl border border-border bg-surface p-4 text-center text-[12.5px] text-fg-3">
        <p>{words}</p>
        <p className="mt-1 flex flex-wrap justify-center gap-x-3">
          {DOCS.map((d) => (
            <span key={d} className="font-semibold text-accent">
              {t[d].title}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
  const app = (s: string) => s.replace('{app}', 'SampTrek');
  return (
    <div className="grid gap-5 break-words text-[13.5px]">
      {box('SampConnect sign-up', t.consent.signup, t.consent.note)}
      {foot('SampConnect sign-in', t.consent.login)}
      {box('SampTrek register', t.consent.appSignup, app(t.consent.appNote))}
      {foot('SampTrek sign-in', app(t.consent.appLogin))}
    </div>
  );
}

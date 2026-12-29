'use client';

import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { TEEN_BLOCKED_WORDS } from '@madp/contracts';
import { translationSaveAction } from '@/app/panel-actions';
import { Copy } from 'lucide-react';
import { Badge, btn, input } from '@/components/ui';
import { LANGUAGES, languageName } from '../bank-meta';
import type { QuestionData } from './question-editor';

const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;

/**
 * One language's wording for a question and its option labels. English is the question itself. On a question teens
 * can see, the panel refuses the teen guardrail words in any of these texts; the same check runs here first as a
 * warning, and the panel's own message is shown if it refuses.
 */
export function TranslationEditor({ question }: { question: QuestionData }) {
  const known = useMemo(() => {
    const set = new Set(Object.keys(question.translations ?? {}));
    for (const o of question.options) for (const l of Object.keys(o.translations ?? {})) set.add(l);
    return [...set].filter((l) => l !== 'en').sort();
  }, [question]);
  const [lang, setLang] = useState(known[0] ?? 'hi');
  const [pending, start] = useTransition();
  const teen =
    question.category.some((c) => c.includes('minor')) ||
    question.profiles.some((p) => p.category.includes('minor'));
  const valid = LANG.test(lang) && lang !== 'en';
  const fill = (l: string) => ({
    label: question.translations?.[l]?.label ?? '',
    description: question.translations?.[l]?.description ?? '',
    options: Object.fromEntries(question.options.map((o) => [o.value, o.translations?.[l] ?? ''])),
  });
  const [form, setForm] = useState(() => fill(lang));
  const pick = (l: string) => {
    setLang(l);
    if (LANG.test(l)) setForm(fill(l));
  };
  const blocked = teen
    ? [
        ['label', form.label],
        ['description', form.description],
        ...Object.entries(form.options).map(([v, t]) => [`option ${v}`, t]),
      ]
        .map(([where, t]) => [where, t?.match(TEEN_BLOCKED_WORDS)?.[0]] as const)
        .filter(([, w]) => w)
    : [];
  const save = () =>
    start(async () => {
      const options = Object.entries(form.options)
        .filter(([, t]) => t.trim())
        .map(([value, label]) => ({ value, label: label.trim() }));
      const r = await translationSaveAction(question.name, {
        lang,
        ...(form.label.trim() ? { label: form.label.trim() } : {}),
        ...(form.description.trim() ? { description: form.description } : {}),
        ...(options.length ? { options } : {}),
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        `Saved the ${lang} wording${r.data.optionsSet ? ` and ${r.data.optionsSet} option labels` : ''}`,
      );
    });
  const empty =
    !form.label.trim() && !form.description.trim() && !Object.values(form.options).some((t) => t.trim());
  const done = (l: string) => {
    const f = fill(l);
    const parts = 1 + question.options.length;
    const filled = (f.label.trim() ? 1 : 0) + Object.values(f.options).filter((t) => t.trim()).length;
    return Math.round((filled / parts) * 100);
  };
  const offered = [...new Set([...known, ...LANGUAGES.map(([c]) => c)])];
  return (
    <section className="rise grid gap-4 rounded-2xl border border-border/80 bg-surface p-5 shadow-soft">
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold text-fg">Translations</h2>
          <p className="text-[12.5px] text-fg-3">
            Pick a language, then fill the boxes next to the English. Blank boxes are left as they are.
          </p>
        </div>
        {teen ? <Badge tone="accent">Teens see this question</Badge> : null}
      </header>
      <div className="flex flex-wrap gap-2">
        {known.map((l) => {
          const pct = done(l);
          return (
            <button
              key={l}
              type="button"
              onClick={() => pick(l)}
              aria-pressed={lang === l}
              className={`grid min-w-32 gap-1 rounded-xl border px-3 py-2 text-left transition hover:-translate-y-0.5 ${lang === l ? 'border-transparent bg-accent-soft ring-2 ring-accent/50' : 'border-border bg-surface'}`}
            >
              <span className="text-[13px] font-semibold text-fg">{languageName(l)}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="grow-x block h-full rounded-full bg-gradient-to-r from-[var(--v3-soft)] to-[var(--v3-ink)]"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="text-[11px] text-fg-3">{pct}% done</span>
            </button>
          );
        })}
        <label className="grid gap-1 text-[12px] text-fg-3">
          {known.length ? 'Or add a language' : 'Language'}
          <select
            value={offered.includes(lang) ? lang : ''}
            onChange={(e) => e.target.value && pick(e.target.value)}
            className={`${input} w-48`}
            aria-label="Language"
          >
            {!offered.includes(lang) ? <option value="">{lang}</option> : null}
            {offered.map((c) => (
              <option key={c} value={c}>
                {languageName(c)} ({c})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 rounded-xl bg-surface-2/50 p-4">
        <Row
          english={question.label}
          value={form.label}
          label="Question"
          onChange={(v) => setForm({ ...form, label: v })}
        />
        <Row
          english={/^\s*[{[]/.test(question.description ?? '') ? '' : (question.description ?? '')}
          value={form.description}
          label="Help text"
          long
          onChange={(v) => setForm({ ...form, description: v })}
        />
        {question.options.length ? (
          <>
            <p className="mt-1 text-[11.5px] font-semibold uppercase tracking-wide text-fg-3">Answers</p>
            {question.options.map((o, i) => (
              <Row
                key={o.value}
                english={o.label}
                value={form.options[o.value] ?? ''}
                label={`Answer ${i + 1}`}
                onChange={(v) => setForm({ ...form, options: { ...form.options, [o.value]: v } })}
              />
            ))}
          </>
        ) : null}
      </div>
      {blocked.length ? (
        <p className="text-[13px] text-danger" role="alert">
          Teens see this question, so the panel will refuse{' '}
          {blocked.map(([where, w]) => `“${w}” in the ${where}`).join(', ')}.
        </p>
      ) : null}
      <div>
        <button
          className={btn.primary}
          disabled={pending || !valid || empty || blocked.length > 0}
          onClick={save}
        >
          Save {valid ? languageName(lang) : ''} translation
        </button>
      </div>
    </section>
  );
}

/** One line: the English on the left, the translation box on the right, and a button to start from the English. */
function Row({
  english,
  value,
  label,
  long,
  onChange,
}: {
  english: string;
  value: string;
  label: string;
  long?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid items-start gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0 rounded-lg bg-surface px-3 py-2 text-[13px] text-fg-2 ring-1 ring-border">
        <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-fg-3">{label}</span>
        {english || <i className="text-fg-3">empty</i>}
      </div>
      {long ? (
        <textarea
          className={`${input} min-h-[64px]`}
          maxLength={2000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} translation`}
        />
      ) : (
        <input
          className={input}
          maxLength={500}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} translation`}
        />
      )}
      <button
        type="button"
        onClick={() => onChange(english)}
        disabled={!english}
        title="Start from the English"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-[12px] font-medium text-fg-3 hover:bg-surface hover:text-fg disabled:opacity-30"
      >
        <Copy className="size-3.5" aria-hidden /> Copy
      </button>
    </div>
  );
}

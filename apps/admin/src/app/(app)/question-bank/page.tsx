import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { BankImport } from './bank-import';
import { BankBoard } from './bank-board';
import type { BankOverview } from '@madp/contracts';
import { FileSpreadsheet, GitBranch, History, Languages, MessageCircleQuestion } from 'lucide-react';
import { VersionActions, type Version } from './versions';
import { TranslationUpload } from './translation-upload';
import { DownloadMenu } from '@/components/files';
import { QuestionScreens } from '@/components/question-screens';
import { translationSheetAction } from '@/app/panel-actions';

export const metadata: Metadata = { title: 'Question bank' };

interface Missing {
  lang: string;
  questions: number;
  complete: number;
  missing: number;
  missingOptions: number;
  items: { name: string; label: string; missingLabel: boolean; missingOptions: number }[];
}
const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;
interface Rules {
  checked: number;
  broken: number;
  rules: { question: string; parent: string; problem: string; values?: string[] }[];
}

const TABS = [
  ['questions', 'Questions', MessageCircleQuestion, 'var(--v1-soft)', 'var(--v1)'],
  ['rules', 'Show-when rules', GitBranch, '#34d399', '#059669'],
  ['versions', 'Versions', History, '#fbbf24', '#f97316'],
  ['translations', 'Translations', Languages, 'var(--v3-soft)', 'var(--v3-ink)'],
  ['import', 'Import and export', FileSpreadsheet, '#38bdf8', '#0284c7'],
] as const;

export default async function QuestionBankPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'questions';
  return (
    <>
      <PageHeader
        eyebrow="Questions"
        title="Question bank"
        description="Every profile question for the brand picked at the top, sorted into topics. Click a tile or topic to filter, click a question to see it the way members do. Teen safety rules are checked on the server."
      />
      <QuestionScreens current="/question-bank" />
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Question bank sections">
        {TABS.map(([k, label, Icon, from, to]) => (
          <Link
            key={k}
            href={`/question-bank?tab=${k}`}
            aria-current={tab === k ? 'page' : undefined}
            className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-[13px] font-semibold shadow-soft transition hover:-translate-y-0.5 ${tab === k ? 'border-transparent bg-surface text-fg ring-2 ring-accent/40' : 'border-border/80 bg-surface text-fg-2 hover:text-fg'}`}
          >
            <span
              className="grid size-7 place-items-center rounded-lg text-white"
              style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            {label}
          </Link>
        ))}
      </nav>
      {await withPanel(async () => {
        if (tab === 'rules') {
          const r = await api<Rules>('/panel/qb/rules/check');
          return (
            <Card>
              <CardHeader
                title={`${fmt(r.broken)} broken rules`}
                hint={`${fmt(r.checked)} questions have a show-when rule. A broken rule points at a question or answer that doesn't exist, so the question never shows.`}
                action={
                  <DownloadMenu
                    screen="question_bank"
                    title="Broken show-when rules"
                    columns={[
                      { key: 'question', label: 'Question' },
                      { key: 'parent', label: 'Shown under' },
                      { key: 'problem', label: 'Problem' },
                      { key: 'values', label: 'Answers that do not exist' },
                    ]}
                    rows={r.rules.map((x) => ({
                      question: x.question,
                      parent: x.parent,
                      problem: x.problem,
                      values: x.values?.join(', ') ?? '',
                    }))}
                  />
                }
              />
              {r.rules.length === 0 ? (
                <EmptyState title="Every show-when rule points at a real question and answer" />
              ) : (
                <Table head={['Question', 'Shown under', 'Problem', 'Answers that do not exist']}>
                  {r.rules.map((x) => (
                    <tr key={x.question}>
                      <td className="px-5 py-2">
                        <Link
                          className="font-mono text-accent hover:underline"
                          href={`/question-bank/${x.question}`}
                        >
                          {x.question}
                        </Link>
                      </td>
                      <td className="px-5 py-2 font-mono">{x.parent}</td>
                      <td className="px-5 py-2">{x.problem}</td>
                      <td className="px-5 py-2 text-fg-2">{x.values?.join(', ') ?? ''}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          );
        }
        if (tab === 'import') return <BankImport />;
        if (tab === 'translations') {
          const lang = LANG.test(sp.lang ?? '') && sp.lang !== 'en' ? sp.lang! : 'hi';
          const category = /^[a-z0-9_-]{1,60}$/.test(sp.category ?? '') ? sp.category : undefined;
          const r = await api<Missing>(
            `/panel/qb/translations/missing?${new URLSearchParams({ lang, ...(category ? { category } : {}) })}`,
          );
          return (
            <Card>
              <CardHeader
                title={`${fmt(r.complete)} of ${fmt(r.questions)} questions are fully translated into ${r.lang}`}
                hint={`${fmt(r.missing)} questions miss their wording or option labels, ${fmt(r.missingOptions)} option labels in all. Open a question to translate it, or fill the sheet in Excel and upload it.`}
                action={
                  <DownloadMenu
                    screen="translations"
                    label="Download sheet"
                    title={`Translations to fill (${r.lang})`}
                    subtitle={`Fill the Translation column in ${r.lang}, then upload it on this tab. Blank cells are skipped.${category ? ` Segment: ${category}.` : ''}`}
                    formats={['xlsx', 'csv']}
                    columns={[
                      { key: 'question', label: 'Question key' },
                      { key: 'part', label: 'Part' },
                      { key: 'value', label: 'Option value' },
                      { key: 'english', label: 'English' },
                      { key: 'translation', label: 'Translation' },
                      { key: 'teens', label: 'Teens see it' },
                    ]}
                    rows={[]}
                    load={translationSheetAction.bind(
                      null,
                      r.lang,
                      r.items.map((x) => x.name),
                    )}
                  />
                }
              />
              <TranslationUpload lang={r.lang} />
              <form
                className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3"
                action="/question-bank"
              >
                <input type="hidden" name="tab" value="translations" />
                <div className="w-28">
                  <input
                    className={`${input} font-mono`}
                    name="lang"
                    defaultValue={lang}
                    placeholder="hi"
                    aria-label="Language"
                  />
                </div>
                <div className="w-56">
                  <input
                    className={input}
                    name="category"
                    defaultValue={category ?? ''}
                    placeholder="Segment, e.g. b2c-minor"
                    aria-label="Segment category"
                  />
                </div>
                <button className={btn.ghost}>Show</button>
              </form>
              {r.items.length === 0 ? (
                <EmptyState title="Nothing missing">
                  Every question here has its wording and option labels in {r.lang}.
                </EmptyState>
              ) : (
                <Table head={['Question', 'English wording', 'Wording', 'Option labels missing']}>
                  {r.items.map((x) => (
                    <tr key={x.name}>
                      <td className="px-5 py-2">
                        <Link
                          className="font-mono text-accent hover:underline"
                          href={`/question-bank/${x.name}`}
                        >
                          {x.name}
                        </Link>
                      </td>
                      <td className="max-w-md truncate px-5 py-2 text-fg-2">{x.label}</td>
                      <td className="px-5 py-2">
                        {x.missingLabel ? (
                          <Badge tone="warn">missing</Badge>
                        ) : (
                          <Badge tone="teal">done</Badge>
                        )}
                      </td>
                      <td className="num px-5 py-2">{fmt(x.missingOptions)}</td>
                    </tr>
                  ))}
                </Table>
              )}
              {r.missing > r.items.length ? (
                <p className="px-5 py-3 text-[12px] text-fg-3">
                  The panel lists the first {fmt(r.items.length)}.
                </p>
              ) : null}
            </Card>
          );
        }
        if (tab === 'versions') {
          const [list, me] = await Promise.all([
            api<Version[]>('/panel/qb/versions'),
            api<{ id: string }>('/auth/me'),
          ]);
          return <VersionActions versions={list} me={me.id} />;
        }
        const overview = await api<BankOverview>('/panel/qb/overview');
        return (
          <>
            {overview.refreshing ? (
              <p className="mb-3 text-[13px] text-fg-2" role="status">
                Showing the bank as read on{' '}
                {overview.asOf ? fmtDate(overview.asOf) : 'the last load'}
                . A newer copy is loading in the background; reload in a minute to see the latest changes.
              </p>
            ) : null}
            <BankBoard overview={overview} initialText={sp.q} initialSegment={sp.category} />
          </>
        );
      })}
    </>
  );
}

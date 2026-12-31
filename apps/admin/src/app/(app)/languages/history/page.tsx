import type { Metadata } from 'next';
import { LuCode, type LuHistoryRow } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, EmptyState, PageHeader, Table, btn, fmtDate, input } from '@/components/ui';
import { EYEBROW, loadDesk } from '../load';

export const metadata: Metadata = { title: 'Language Universe history' };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const asked = LuCode.safeParse((await searchParams).lang);
  const lang = asked.success ? asked.data : '';
  const [d, rows] = await Promise.all([
    loadDesk(),
    api<LuHistoryRow[]>(`/languages/history${lang ? `?lang=${lang}` : ''}`),
  ]);
  const name = (c: string) => d.languages.find((l) => l.code === c)?.name ?? c;
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Language Universe history"
        description="Who did what, the last 200 changes. Nothing here can be changed; older ones are in the audit log."
      />
      <Card>
        <form action="/languages/history" className="flex flex-wrap gap-2 border-b border-border px-5 py-4">
          <select name="lang" defaultValue={lang} aria-label="Language" className={`${input} max-w-xs`}>
            <option value="">Every language</option>
            {d.languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
          <button className={btn.secondary}>Show</button>
        </form>
        {rows.length ? (
          <Table head={['When', 'Who', 'What', 'Language', 'Details']}>
            {rows.map((l, i) => (
              <tr key={i} className="align-top">
                <td className="px-5 py-3 text-fg-3">{fmtDate(l.at)}</td>
                <td className="px-5 py-3">{l.by}</td>
                <td className="px-5 py-3 font-medium first-letter:uppercase">{l.did}</td>
                <td className="px-5 py-3">{l.lang ? name(l.lang) : '—'}</td>
                <td dir="auto" className="max-w-md px-5 py-3 text-fg-2">
                  {l.text}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <EmptyState title="Nothing yet" />
        )}
      </Card>
    </>
  );
}

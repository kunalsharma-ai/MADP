import type { Metadata } from 'next';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardHeader, PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { ImportBox } from './import-box';

export const metadata: Metadata = { title: 'Import & launch check' };

export default async function ImportPage() {
  const lc = await api<{ checks: { key: string; ok: boolean; label: string; detail: string[] }[] }>(
    '/support/config/launch-check',
  );
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Import & launch check"
        description="Load intents, keywords, synonyms, rules, templates, FAQ and sensitive words from CSV files in the spec's formats. Every file gets a dry run first with an error for each bad row; nothing is saved while any row has an error. The replay test runs real member questions through the matcher and shows how many land on the right topic."
      />
      <SubNav />
      <Card className="mb-4">
        <CardHeader
          title="Ready for launch?"
          hint="The checklist of spec 19.4, worked out from the bank as it is now."
        />
        <ul className="grid gap-2 px-5 py-4 text-[13px] md:grid-cols-2">
          {lc.checks.map((c) => (
            <li
              key={c.key}
              className={`rounded-xl border px-3 py-2 ${c.ok ? 'border-teal/30 bg-teal-soft' : 'border-warn/30 bg-warn-soft'}`}
            >
              <p className="flex items-center gap-2 font-semibold">
                {c.ok ? (
                  <CheckCircle2 className="size-4 text-teal" aria-hidden />
                ) : (
                  <CircleAlert className="size-4 text-warn" aria-hidden />
                )}
                {c.label}
              </p>
              {c.detail.length ? (
                <details className="mt-1 text-[12px] text-fg-2">
                  <summary className="cursor-pointer">
                    {c.ok ? 'Details' : `${c.detail.length}${c.detail.length >= 50 ? '+' : ''} to fix`}
                  </summary>
                  <p className="mt-1 break-words">{c.detail.join(' · ')}</p>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <ImportBox />
    </>
  );
}

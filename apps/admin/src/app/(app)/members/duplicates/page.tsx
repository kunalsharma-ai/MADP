import type { Metadata } from 'next';
import Link from 'next/link';
import { withPanel } from '@/lib/panel';
import { PageHeader, btn } from '@/components/ui';
import { DuplicatePanel, RulePicker, ruleOf, type DuplicateParams } from './duplicate-panel';

export const metadata: Metadata = { title: 'Duplicate members' };

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<DuplicateParams> }) {
  const sp = await searchParams;
  return (
    <>
      <PageHeader
        eyebrow="Panel · Members"
        title="Duplicate members"
        description="Likely duplicate accounts in the brand picked at the top, with e-mail and phone masked. A merge always starts as a dry run that shows what moves; merging moves points and history to the kept account, closes the duplicate and e-mails the member. Teen accounts are never merged. Every step is in the audit log, and a merge can be undone."
        actions={
          <span className="flex flex-wrap gap-2">
            <Link href="/audience/duplicates" className={btn.secondary}>
              All panels
            </Link>
            <Link href="/members" className={btn.secondary}>
              Back to members
            </Link>
          </span>
        }
      />
      {await withPanel(async (brand) => (
        <div className="grid gap-4">
          <RulePicker by={ruleOf(sp)} path="/members/duplicates" />
          {await DuplicatePanel({ brand, sp, path: '/members/duplicates' })}
        </div>
      ))}
    </>
  );
}

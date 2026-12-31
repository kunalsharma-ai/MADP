import type { Metadata } from 'next';
import Link from 'next/link';
import { LU_KINDS, type LuKind } from '@madp/contracts';
import { PageHeader, btn } from '@/components/ui';
import { EYEBROW, canIn, loadDesk } from '../../load';
import { kindName } from '../../shape';
import { EntryEditor } from '../editor';

export const metadata: Metadata = { title: 'New entry' };

export default async function NewEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; lang?: string }>;
}) {
  const [sp, desk, can] = await Promise.all([searchParams, loadDesk(), canIn('language_universe')]);
  const kind: LuKind = sp.kind && Object.hasOwn(LU_KINDS, sp.kind) ? (sp.kind as LuKind) : 'word';
  const langs = desk.languages.map((l) => ({ code: l.code, name: l.name, rtl: l.rtl }));
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={`New: ${kindName(kind).toLowerCase()}`}
        description="It starts as a draft. Give the same meaning the same key in every language."
        actions={
          <Link className={btn.secondary} href="/languages/content">
            All entries
          </Link>
        }
      />
      <EntryEditor
        langs={langs}
        can={can.create}
        start={{
          lang: langs.some((l) => l.code === sp.lang) ? sp.lang! : (langs[0]?.code ?? 'en'),
          kind,
          key: '',
          level: 'a1',
          data: {},
          source: '',
          licence: '',
        }}
      />
    </>
  );
}

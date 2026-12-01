import type { Metadata } from 'next';
import Link from 'next/link';
import type { BankOverview } from '@madp/contracts';
import { ArrowLeft } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { Card, CardHeader, PageHeader } from '@/components/ui';
import { QuestionEditor, type QuestionData } from './question-editor';

export const metadata: Metadata = { title: 'Question' };

export default async function QuestionPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const isNew = name === 'new';
  return (
    <>
      <Link
        href="/question-bank"
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-2 hover:text-accent"
      >
        <ArrowLeft className="size-4" aria-hidden /> All questions
      </Link>
      {await withPanel(async () => {
        let q: QuestionData | null = null;
        if (!isNew) {
          try {
            q = await api<QuestionData>(`/panel/questions/${encodeURIComponent(name)}`);
          } catch (e) {
            if (e instanceof ApiError && e.status === 404)
              return (
                <Card>
                  <CardHeader title="No such question on this brand" />
                </Card>
              );
            throw e;
          }
        }
        // The parent picker lists the brand's other questions. If the overview can't be read the picker is empty.
        const others = await api<BankOverview>('/panel/qb/overview')
          .then((o) => o.questions.filter((x) => x.name).map((x) => ({ name: x.name, label: x.label })))
          .catch(() => []);
        return (
          <>
            <PageHeader
              eyebrow={isNew ? 'Question bank' : `Question bank · ${name}`}
              title={isNew ? 'New question' : q!.label || name}
              description={
                isNew
                  ? 'Write the question, pick how members answer, then choose who is asked. You add the answers after saving.'
                  : `Used in ${q!.profiles.length ? q!.profiles.map((p) => `${p.slug} (${p.category})`).join(', ') : 'no profile yet'}. The key never changes once members answer; everything else can.`
              }
            />
            <QuestionEditor question={q} others={others} />
          </>
        );
      })}
    </>
  );
}

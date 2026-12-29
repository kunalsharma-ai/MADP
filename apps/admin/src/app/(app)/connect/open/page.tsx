import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, PageHeader, btn } from '@/components/ui';
import { OPEN_PROBLEMS } from './problems';

export const metadata: Metadata = { title: 'SampConnect' };

export default async function OpenConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ problem?: string }>;
}) {
  const { problem } = await searchParams;
  const p = problem
    ? Object.hasOwn(OPEN_PROBLEMS, problem)
      ? OPEN_PROBLEMS[problem]
      : OPEN_PROBLEMS.other
    : null;
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect"
        description="Your own digital engagement space: people, messages, games, learning and news."
      />
      <Card>
        <div className="grid gap-4 px-6 py-6 text-sm text-fg-2">
          {p ? (
            <div role="alert" className="max-w-2xl rounded-xl border border-border bg-surface-2 px-4 py-3">
              <p className="font-semibold text-fg">{p.title}</p>
              <p className="mt-1">{p.text}</p>
              {p.settings ? (
                <p className="mt-2">
                  <Link className="font-medium text-accent underline" href="/connect?tab=settings">
                    Go to SampConnect settings
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="max-w-2xl">
            You open it as yourself, with your name from MADP. There is no other password. You are not shown
            to members until you press Join there, and you can leave again at any time.
          </p>
          <p>
            {/* a plain link: the address it leads to works once, so it must not be fetched ahead */}
            <a className={btn.primary} href="/connect/open/go" target="_blank" rel="noopener">
              {p ? 'Try again in a new tab' : 'Open SampConnect in a new tab'}
            </a>
          </p>
        </div>
      </Card>
    </>
  );
}

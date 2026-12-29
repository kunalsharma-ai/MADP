import type { Metadata } from 'next';
import { Card, PageHeader, btn } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect' };

export default function OpenConnectPage() {
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect"
        description="Your own digital engagement space: people, messages, games, learning and news."
      />
      <Card>
        <div className="grid gap-4 px-6 py-6 text-sm text-fg-2">
          <p className="max-w-2xl">
            You open it as yourself, with your name from MADP. There is no other password. You are not shown
            to members until you press Join there, and you can leave again at any time.
          </p>
          <p>
            {/* a plain link: the address it leads to works once, so it must not be fetched ahead */}
            <a className={btn.primary} href="/connect/open/go" target="_blank" rel="noopener">
              Open SampConnect in a new tab
            </a>
          </p>
        </div>
      </Card>
    </>
  );
}

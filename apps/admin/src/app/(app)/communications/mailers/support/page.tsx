import type { Metadata } from 'next';
import Link from 'next/link';
import type { PanelCode } from '@madp/contracts';
import { api } from '@/lib/api';
import { panelShort } from '@/lib/panel-names';
import { getPanels } from '@/lib/panels';
import { Badge, Card, CardHeader, EmptyState, PageHeader, PanelChip, pill } from '@/components/ui';

export const metadata: Metadata = { title: 'Support mails' };

type SupportMail = {
  panel: PanelCode;
  kind: 'resolved' | 'reply';
  subject: string;
  html: string;
  text: string;
  replyTo: string | null;
};

const KIND_LABEL = { resolved: 'Ticket solved', reply: 'Team reply' } as const;

/** The support mails MADP sends for each panel, with sample words. Read-only: nothing is sent from here. */
export default async function SupportMailsPage({
  searchParams,
}: {
  searchParams: Promise<{ panel?: string }>;
}) {
  const panelList = await getPanels();
  const sp = await searchParams;
  const panel = panelList.map((x) => x.code).includes(sp.panel ?? '') ? (sp.panel as PanelCode) : undefined;
  const { mails } = await api<{ mails: SupportMail[] }>(
    `/communications/mailers/support${panel ? `?panel=${panel}` : ''}`,
  );
  const panels = [...new Set(mails.map((m) => m.panel))];
  return (
    <>
      <PageHeader
        eyebrow="Mailer library"
        title="Support mails"
        description="The e-mails a member gets when the support team replies to a ticket or marks it solved, in each panel's own look: logo, colours, artwork, signature, support address, legal footer and privacy link. They are shown here with sample words. The real mail fills in the member's first name, the ticket number and the team's message, and goes out only through Sending control and the panel's own mail server, never to teens or DEMO members. Nothing is sent from this screen."
      />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1.5 text-[13px]">
        <Link href="/communications/mailers" className={pill(false)}>
          ← Mailer library
        </Link>
        <span className="mx-2 text-fg-3">·</span>
        {[undefined, ...panelList.map((x) => x.code)].map((p) => (
          <Link
            key={p ?? 'all'}
            href={`/communications/mailers/support${p ? `?panel=${p}` : ''}`}
            className={pill(panel === p)}
          >
            {p ? panelShort(p, panelList) : 'Every panel'}
          </Link>
        ))}
      </nav>
      {mails.length === 0 ? <EmptyState title="No panels in this brand" /> : null}
      <div className="space-y-4">
        {panels.map((p) => (
          <Card key={p}>
            <CardHeader
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <PanelChip panel={p} /> Support mails
                </span>
              }
              hint={(() => {
                const r = mails.find((m) => m.panel === p)?.replyTo;
                return r ? `Member replies go to ${r}` : 'No support address set: replies go to the sender';
              })()}
            />
            <div className="grid gap-4 p-4 xl:grid-cols-2">
              {mails
                .filter((m) => m.panel === p)
                .map((m) => (
                  <section key={m.kind} className="min-w-0 rounded-xl border border-border">
                    <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
                      <Badge tone={m.kind === 'resolved' ? 'teal' : 'accent'}>{KIND_LABEL[m.kind]}</Badge>
                      <span className="min-w-0 truncate text-[13px] text-fg-2" title={m.subject}>
                        {m.subject}
                      </span>
                    </header>
                    <iframe
                      title={`${p} ${KIND_LABEL[m.kind]} preview`}
                      sandbox=""
                      srcDoc={m.html}
                      className="h-[1100px] w-full bg-white"
                    />
                    <details className="border-t border-border px-4 py-2.5 text-[13px]">
                      <summary className="cursor-pointer text-fg-2">Plain-text version</summary>
                      <pre className="mt-2 whitespace-pre-wrap font-mono text-[12px] text-fg-2">{m.text}</pre>
                    </details>
                  </section>
                ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import type { PanelCode } from '@madp/contracts';
import { api } from '@/lib/api';
import { panelShort } from '@/lib/panel-names';
import { getPanels } from '@/lib/panels';
import { Badge, Card, CardHeader, EmptyState, PageHeader, PanelChip, pill } from '@/components/ui';

export const metadata: Metadata = { title: 'Account mails' };

type AccountMail = {
  panel: PanelCode;
  kind: 'hold' | 'deactivate' | 'delete' | 'purged' | 'reactivate' | 'merged';
  subject: string;
  html: string;
  text: string;
  replyTo: string | null;
};

const KIND_LABEL = {
  hold: 'On hold',
  deactivate: 'Deactivated',
  delete: 'Deleted',
  purged: 'Deleted for good',
  reactivate: 'Active again',
  merged: 'Accounts merged',
} as const;

/** The account mails MADP sends for each panel, with sample dates. Read-only: nothing is sent from here. */
export default async function AccountMailsPage({
  searchParams,
}: {
  searchParams: Promise<{ panel?: string }>;
}) {
  const panelList = await getPanels();
  const sp = await searchParams;
  const panel = panelList.map((x) => x.code).includes(sp.panel ?? '') ? (sp.panel as PanelCode) : undefined;
  const { mails } = await api<{ mails: AccountMail[] }>(
    `/communications/mailers/account${panel ? `?panel=${panel}` : ''}`,
  );
  const panels = [...new Set(mails.map((m) => m.panel))];
  return (
    <>
      <PageHeader
        eyebrow="Mailer library"
        title="Account mails"
        description="The e-mails a member gets when Data requests puts their account on hold, deactivates it, deletes it, deletes it for good, or makes it active again (by an admin, at the end of a deactivation, or on restore), and after two of their accounts are merged. Each is in the panel's own look: logo, colours, artwork, signature, support address, legal footer and privacy link. They are shown here with sample dates and a sample note. The real mail fills in the member's first name, the dates and the note for the member, if one was written. It is a service mail about the member's own account, so it needs no marketing opt-in and has no unsubscribe link. It goes out only through Sending control and the panel's own mail server, and never to DEMO members. Nothing is sent from this screen."
      />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1.5 text-[13px]">
        <Link href="/communications/mailers" className={pill(false)}>
          ← Mailer library
        </Link>
        <span className="mx-2 text-fg-3">·</span>
        {[undefined, ...panelList.map((x) => x.code)].map((p) => (
          <Link
            key={p ?? 'all'}
            href={`/communications/mailers/account${p ? `?panel=${p}` : ''}`}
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
                  <PanelChip panel={p} /> Account mails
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
                      <Badge tone={m.kind === 'reactivate' ? 'teal' : 'accent'}>{KIND_LABEL[m.kind]}</Badge>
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

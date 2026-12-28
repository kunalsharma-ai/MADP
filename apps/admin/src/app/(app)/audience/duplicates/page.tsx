import type { Metadata } from 'next';
import Link from 'next/link';
import type { PanelCode, SessionUser } from '@madp/contracts';
import { AudienceTabs } from '@/components/audience-tabs';
import { Card, EmptyState, PageHeader, PanelChip, btn, fmt, pill } from '@/components/ui';
import { api } from '@/lib/api';
import { onPanel } from '@/lib/panel';
import { getPanels } from '@/lib/panels';
import {
  DuplicatePanel,
  RulePicker,
  ruleOf,
  type DuplicateParams,
} from '../../members/duplicates/duplicate-panel';

export const metadata: Metadata = { title: 'Audience duplicates' };

const PATH = '/audience/duplicates';
/** How many groups of each panel show while every panel is on the screen. */
const PREVIEW = 3;

/**
 * Duplicate accounts of every panel on one screen (Kunal, 28 Dec 2026). Merging stays inside a panel: accounts on
 * different panels are only linked to one person, on Identity review.
 */
export default async function AudienceDuplicatesPage({
  searchParams,
}: {
  searchParams: Promise<DuplicateParams>;
}) {
  const [sp, me, all] = await Promise.all([searchParams, api<SessionUser>('/auth/me'), getPanels()]);
  const mayRead = (code: string) =>
    me.permissions.includes('members.read') ||
    (me.brandPermissions[code as PanelCode] ?? []).includes('members.read');
  const panels = all.filter((p) => mayRead(p.code));
  const picked = panels.find((p) => p.code === sp.panel);
  const by = ruleOf(sp);
  const canLink = me.permissions.includes('identity.review');
  const queue = canLink
    ? await api<{ totals: Record<string, number> }>('/identity/candidates?status=pending').catch(() => null)
    : null;
  const href = (panel?: string) => `${PATH}?${new URLSearchParams({ ...(panel ? { panel } : {}), by })}`;
  const shown = picked ? [picked] : panels;
  const sections = await Promise.all(
    shown.map(async (p) => ({
      code: p.code,
      node: await onPanel(p.code as 't2o' | 'mfr' | 'mho', (brand) =>
        DuplicatePanel({
          brand,
          sp,
          path: PATH,
          ...(picked
            ? {}
            : {
                preview: PREVIEW,
                more: (total: number) => (
                  <Link href={href(p.code)} className={`${btn.secondary} w-fit`}>
                    See all {fmt(total)} groups of {p.shortName}
                  </Link>
                ),
              }),
        }),
      ),
    })),
  );
  return (
    <>
      <PageHeader
        eyebrow="Audience"
        title="Audience"
        description="Likely duplicate accounts in every panel, with e-mail and phone masked. Pick the account to keep, run the dry run, then merge: points and history move to the kept account, the duplicate closes and the member gets an e-mail. Teen accounts are never merged, and a merge can be undone."
      />
      <AudienceTabs current="duplicates" />
      <div className="grid gap-4">
        {canLink ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px] text-fg-2">
              <span>
                <b className="text-fg">Same person on two panels?</b> Those accounts are linked, not merged:
                each panel keeps its own points and consents.
                {queue ? ` ${fmt(queue.totals.pending ?? 0)} waiting for review.` : ''}
              </span>
              <Link href="/identity" className={btn.secondary}>
                Open Identity review
              </Link>
            </div>
          </Card>
        ) : null}
        {panels.length === 0 ? (
          <Card>
            <EmptyState title="Not permitted">
              Seeing duplicate accounts needs the members.read permission on a panel.
            </EmptyState>
          </Card>
        ) : (
          <>
            <nav aria-label="Panel" className="flex flex-wrap gap-1.5 text-[13px]">
              <Link href={href()} className={pill(!picked)}>
                All panels
              </Link>
              {panels.map((p) => (
                <Link key={p.code} href={href(p.code)} className={pill(picked?.code === p.code)}>
                  {p.name}
                </Link>
              ))}
            </nav>
            <RulePicker by={by} path={PATH} panel={picked?.code} />
          </>
        )}
        {sections.map((s) => (
          <section key={s.code} className="grid gap-3" aria-label={s.code.toUpperCase()}>
            <h2>
              <PanelChip panel={s.code} />
            </h2>
            {s.node}
          </section>
        ))}
      </div>
    </>
  );
}

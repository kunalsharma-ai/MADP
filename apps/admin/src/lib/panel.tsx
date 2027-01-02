import 'server-only';
import type { ReactNode } from 'react';
import { ApiError, currentBrand } from '@/lib/api';
import Link from 'next/link';
import { Card, EmptyState } from '@/components/ui';
import { BrandPicker } from '@/components/brand-picker';
import { getPanels } from '@/lib/panels';

/**
 * Members, question bank and profiles work in one brand at a time. Renders a prompt when "All brands" is picked, and
 * a clear message when the brand's panel admin API is not connected yet, instead of an error page.
 */
export async function withPanel(
  render: (brand: 't2o' | 'mfr' | 'mho') => Promise<ReactNode>,
  /** A screen that can also show every panel together gives the address of that view. */
  { allHref }: { allHref?: string } = {},
): Promise<ReactNode> {
  const brand = await currentBrand();
  if (!brand || brand === 'all')
    return (
      <Card>
        <EmptyState title="Which brand do you want to work on?">
          {allHref
            ? 'Pick one panel to work in, or see all of them together (you can switch any time at the top).'
            : 'This screen works on one brand at a time. Pick one below (you can switch any time at the top).'}
          <BrandPicker
            allHref={allHref}
            panels={(await getPanels()).map(({ code, name, shortName }) => ({ code, name, shortName }))}
          />
        </EmptyState>
      </Card>
    );
  return onPanel(brand as Brand, render);
}

type Brand = 't2o' | 'mfr' | 'mho';

/**
 * Like withPanel for a named panel, whatever the switcher says: for a screen that shows several panels at once. A
 * panel that is slow, missing or too old gets its own message, so the others on the screen still show.
 */
export async function onPanel(
  brand: Brand,
  render: (brand: Brand) => Promise<ReactNode>,
): Promise<ReactNode> {
  try {
    return await render(brand);
  } catch (e) {
    if (e instanceof ApiError && e.status === 503 && /not connected yet/i.test(e.message))
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} is not connected yet`}>
            Add the panel&apos;s address and its admin token on{' '}
            <Link href="/panel-connections" className="font-semibold text-accent hover:underline">
              Panel connections
            </Link>
            , then come back. The same token runs this screen; no separate secret is needed.
          </EmptyState>
        </Card>
      );
    if (e instanceof ApiError && e.status === 504)
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} is slow to answer right now`}>
            {e.message || 'The panel did not answer in time.'} Nothing was lost: reload this page in a minute.
            If it keeps happening, press Test connection on{' '}
            <Link href="/panel-connections" className="font-semibold text-accent hover:underline">
              Panel connections
            </Link>{' '}
            to see how fast the panel answers.
          </EmptyState>
        </Card>
      );
    if (e instanceof ApiError && (e.status === 503 || e.status === 502))
      return (
        <Card>
          <EmptyState title={`MADP can't reach ${brand.toUpperCase()} right now`}>
            {e.message || 'The panel did not answer.'} Check the admin API address on{' '}
            <Link href="/panel-connections" className="font-semibold text-accent hover:underline">
              Panel connections
            </Link>{' '}
            and press Test connection there.
          </EmptyState>
        </Card>
      );
    // A panel answers 404 to a record that is gone, and (on a panel without token sign-in) to its whole admin API
    // until MADP_ADMIN_API_SECRETS is set.
    if (e instanceof ApiError && e.status === 404)
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} doesn't have this screen yet`}>
            The panel&apos;s admin API answered &ldquo;not found&rdquo; for this screen. Either the
            panel&apos;s backend on the server is older than its code (redeploy it with a freshly built image,
            then press Check contract on{' '}
            <Link href="/panel-connections" className="font-semibold text-accent hover:underline">
              Panel connections
            </Link>
            ), or the panel doesn&apos;t keep this data at all. MFR serves every screen today.
          </EmptyState>
        </Card>
      );
    // The panel's contract does not list this feature (its backend is older, or it has no such data).
    if (e instanceof ApiError && e.status === 501)
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} doesn't offer this screen yet`}>
            {e.message || 'The panel does not serve this feature.'} When the panel&apos;s backend update that
            adds it is deployed, this screen fills in by itself. You can check what each panel offers on{' '}
            <Link href="/connectors" className="font-semibold text-accent hover:underline">
              Connectors &amp; sync
            </Link>{' '}
            (More, then What MADP can read).
          </EmptyState>
        </Card>
      );
    if (e instanceof ApiError && e.status === 403)
      return (
        <Card>
          <EmptyState title="Not permitted">{e.message}</EmptyState>
        </Card>
      );
    throw e;
  }
}

/**
 * For one card of a screen: null when the panel doesn't serve that part (501, or 404 from an older backend), so the
 * rest of the screen still shows. Other errors go up to withPanel as before.
 */
export function notServed(e: unknown): null {
  if (e instanceof ApiError && (e.status === 501 || e.status === 404)) return null;
  throw e;
}

/** The note on a card whose panel doesn't serve it and MADP has no copy of it. */
export function NotServed({ brand, what }: { brand: string; what: string }) {
  return (
    <Card>
      <EmptyState title={`${brand.toUpperCase()} doesn't share its ${what} with MADP`}>
        The panel&apos;s admin API has no {what} screen, and MADP&apos;s sync doesn&apos;t carry them, so
        there is nothing to show here without a change in the panel.
      </EmptyState>
    </Card>
  );
}

/** The note on a card filled from MADP's own synced copy because the panel doesn't serve it. */
export function FromCopy({ brand, children }: { brand: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-[12.5px] text-fg-2">
      <b>From MADP&apos;s copy.</b> {brand.toUpperCase()}&apos;s admin API doesn&apos;t serve this, so these
      numbers come from what MADP has synced. {children}
    </div>
  );
}

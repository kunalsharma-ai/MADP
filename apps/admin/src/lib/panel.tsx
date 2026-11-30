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
): Promise<ReactNode> {
  const brand = await currentBrand();
  if (!brand || brand === 'all')
    return (
      <Card>
        <EmptyState title="Which brand do you want to work on?">
          This screen works on one brand at a time. Pick one below (you can switch any time at the top).
          <BrandPicker
            panels={(await getPanels()).map(({ code, name, shortName }) => ({ code, name, shortName }))}
          />
        </EmptyState>
      </Card>
    );
  try {
    return await render(brand as 't2o' | 'mfr' | 'mho');
  } catch (e) {
    if (e instanceof ApiError && e.status === 503 && /not connected yet/i.test(e.message))
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} admin API is not set up yet`}>
            This screen works through the panel&apos;s admin API, which is separate from the sync token. It
            needs the admin API address and admin secret (step 3 on{' '}
            <Link href="/panel-connections" className="font-semibold text-accent hover:underline">
              Panel connections
            </Link>
            ), and the same secret set on the panel as MADP_ADMIN_API_SECRETS. The sync token alone is enough
            for the Question registry, Audience and reports once live sync is on.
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
    // A panel answers 404 to its whole admin API until MADP_ADMIN_API_SECRETS is set, and to a record that is gone.
    if (e instanceof ApiError && e.status === 404)
      return (
        <Card>
          <EmptyState title={`${brand.toUpperCase()} answered “not found”`}>
            Either the record was removed, or the panel&apos;s admin API is switched off: it answers this to
            every request until MADP&apos;s shared secret is set on the panel (MADP_ADMIN_API_SECRETS), which
            is a deploy step for Kunal to approve.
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

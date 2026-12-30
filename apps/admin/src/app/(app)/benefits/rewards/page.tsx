import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, pill } from '@/components/ui';
import { canIn, loadBenefits } from '../load';
import { Campaigns } from './campaigns';
import { Brands, Categories } from './shelves';
import { Rewards } from './rewards';

export const metadata: Metadata = { title: 'Vouchers & offers' };

const TABS = {
  rewards: 'Rewards',
  campaigns: 'Campaigns',
  brands: 'Brands',
  categories: 'Categories',
} as const;
type Tab = keyof typeof TABS;

export default async function BenefitRewardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const tab: Tab = Object.hasOwn(TABS, sp.tab ?? '') ? (sp.tab as Tab) : 'rewards';
  const [d, can] = await Promise.all([loadBenefits(), canIn('benefits_rewards')]);
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="Vouchers & offers"
        description="What members can get for their SampConnect points. Only put up what you really have: a brand appears here only because you added it."
      />
      <nav aria-label="Part" className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link
            key={t}
            href={`/benefits/rewards${t === 'rewards' ? '' : `?tab=${t}`}`}
            className={pill(t === tab)}
            aria-current={t === tab ? 'page' : undefined}
          >
            {TABS[t]}
          </Link>
        ))}
      </nav>
      {tab === 'rewards' ? (
        <Rewards desk={d} can={can} openNew={sp.new === '1' && can.create} />
      ) : tab === 'campaigns' ? (
        <Campaigns rows={d.campaigns} can={can} />
      ) : tab === 'brands' ? (
        <Brands rows={d.brands} can={can} />
      ) : (
        <Categories rows={d.categories} can={can} />
      )}
    </>
  );
}

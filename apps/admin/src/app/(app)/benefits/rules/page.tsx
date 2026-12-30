import type { Metadata } from 'next';
import type { CoinRulesView } from '@madp/contracts';
import { PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { canIn } from '../load';
import { RulesForm } from './rules-form';

export const metadata: Metadata = { title: 'SampCoin rules' };

export default async function CoinRulesPage() {
  const [view, can] = await Promise.all([api<CoinRulesView>('/benefits/rules'), canIn('benefits_rules')]);
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="SampCoin rules"
        description="What brings SampCoins in Games, Brain Arena and Streaks, and the most one person can earn. SampCoins earned before stay."
      />
      <RulesForm key={view.history[0]?.id ?? 'first'} view={view} canEdit={!!can.edit} />
    </>
  );
}

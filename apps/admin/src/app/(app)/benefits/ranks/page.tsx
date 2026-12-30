import type { Metadata } from 'next';
import type { RankSettingsView } from '@madp/contracts';
import { PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { canIn } from '../load';
import { RanksForm } from './ranks-form';

export const metadata: Metadata = { title: 'Ranks & achievements' };

export default async function RanksPage() {
  const [view, can] = await Promise.all([api<RankSettingsView>('/benefits/ranks'), canIn('benefits_ranks')]);
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="Ranks & achievements"
        description="Games ranks, Brain Arena ranks, streak titles, achievements and gaming names. A rank comes only from checked results: SampCoins never buy one."
      />
      <RanksForm key={JSON.stringify(view.settings)} view={view} canEdit={!!can.edit} />
    </>
  );
}

import type { Metadata } from 'next';
import type { BenefitPartner } from '@madp/contracts';
import { PageHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { canIn, loadBenefits } from '../load';
import { SettingsForm } from './settings-form';

export const metadata: Metadata = { title: 'Reward settings' };

export default async function BenefitSettingsPage() {
  const [d, can, rewards] = await Promise.all([
    loadBenefits(),
    canIn('benefits_settings'),
    canIn('benefits_rewards'),
  ]);
  const partner = can.edit
    ? await api<BenefitPartner>('/benefits/partner').catch((e: unknown) => {
        if (e instanceof ApiError) return null;
        throw e;
      })
    : null;
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="Reward settings"
        description="The switches, limits and words of the whole section. A change works at once, for every panel and the SampConnect app."
      />
      <SettingsForm
        desk={d}
        canEdit={!!can.edit}
        canCount={!!rewards.manage}
        partner={partner?.url ?? null}
      />
    </>
  );
}

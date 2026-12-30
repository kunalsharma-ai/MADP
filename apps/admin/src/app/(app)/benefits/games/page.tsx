import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { canIn, loadBenefits } from '../load';
import { Games } from './games';

export const metadata: Metadata = { title: 'Scratch cards & wheels' };

export default async function BenefitGamesPage() {
  const [d, can] = await Promise.all([loadBenefits(), canIn('benefits_games')]);
  return (
    <>
      <PageHeader
        eyebrow="Rewards & Benefits"
        title="Scratch cards & wheels"
        description="You set the results, their chances and how many there are. The server draws, and members see the real chances."
      />
      {d.settings.chance ? null : (
        <p
          role="note"
          className="mb-4 rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13.5px]"
        >
          <strong>Closed for members.</strong> Draws for prizes have laws of their own in every country and
          state. Ask a lawyer first, then switch them on in{' '}
          <Link className="font-semibold underline" href="/benefits/settings#chance">
            Reward settings
          </Link>
          . You can prepare everything here before that.
        </p>
      )}
      <Games desk={d} can={can} />
    </>
  );
}

import type { Metadata } from 'next';
import type { BankOverview } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { PageHeader } from '@/components/ui';
import type { DraftSummary } from './shared';
import { StudioHome, type ProfileCard } from './studio-home';

export const metadata: Metadata = { title: 'Questionnaire builder' };

export default async function QuestionnairesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Questionnaire builder"
        description="Change what members are asked in a profile: its pages, its questions and when each one shows. Pick a profile, make your changes, then a second admin approves before anything reaches the panel."
      />
      {await withPanel(async (brand) => {
        const [drafts, profiles, bank] = await Promise.all([
          api<DraftSummary[]>('/questionnaires/drafts'),
          api<ProfileCard[]>('/panel/profiles'),
          // Only for "where is this question asked"; the screen works without it.
          api<BankOverview>('/panel/qb/overview')
            .then((o) => o.questions.filter((q) => q.name))
            .catch(() => []),
        ]);
        return <StudioHome brand={brand} profiles={profiles} drafts={drafts} bank={bank} error={error} />;
      })}
    </>
  );
}

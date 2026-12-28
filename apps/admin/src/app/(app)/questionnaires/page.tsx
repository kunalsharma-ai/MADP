import type { Metadata } from 'next';
import type { BankOverview } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { PageHeader } from '@/components/ui';
import { QuestionScreens } from '@/components/question-screens';
import type { DraftSummary } from './shared';
import { StudioHome, type ProfileCard } from './studio-home';

export const metadata: Metadata = { title: 'Questionnaire builder' };

export default async function QuestionnairesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; category?: string; slug?: string; add?: string }>;
}) {
  const { error, category, slug, add } = await searchParams;
  // "Add to profile" links from the question registry and the Profiles screen open that profile's start dialog.
  const KEY = /^[a-z0-9][a-z0-9_.-]{0,79}$/i;
  // segment names can have a space (MyHealthOpinions: "care giver", "healthcare professional")
  const SEGMENT = /^[a-z0-9][a-z0-9 _.-]{0,39}$/i;
  const startAt =
    category && slug && SEGMENT.test(category) && KEY.test(slug)
      ? { category, slug, add: add && KEY.test(add) ? add.toLowerCase() : undefined }
      : undefined;
  return (
    <>
      <PageHeader
        eyebrow="Questions"
        title="Questionnaire builder"
        description="Change what members are asked in a profile: its pages, its questions and when each one shows. Pick a profile, make your changes, then a second admin approves before anything reaches the panel."
      />
      <QuestionScreens current="/questionnaires" />
      {await withPanel(async (brand) => {
        const [drafts, profiles, bank] = await Promise.all([
          api<DraftSummary[]>('/questionnaires/drafts'),
          api<ProfileCard[]>('/panel/profiles'),
          // Only for "where is this question asked"; the screen works without it.
          api<BankOverview>('/panel/qb/overview')
            .then((o) => o.questions.filter((q) => q.name))
            .catch(() => []),
        ]);
        return <StudioHome brand={brand} profiles={profiles} drafts={drafts} bank={bank} error={error} startAt={startAt} />;
      })}
    </>
  );
}

import type { Metadata } from 'next';
import type { SpecialEventCalendar, SpecialEventsView } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SpecialEventsBoard } from './board';

export const metadata: Metadata = { title: 'Special events' };

export default async function SpecialEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const view = await api<SpecialEventsView>('/special-events');
  const now = Number(view.today.slice(0, 4));
  const asked = Number((await searchParams).year);
  const year = asked >= now - 1 && asked <= now + 5 ? asked : now;
  const calendar = await api<SpecialEventCalendar>(
    `/special-events/calendar?from=${year}-01-01&to=${year}-12-31`,
  );
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Special events"
        description="Festivals, national days and awareness days dress every dashboard by themselves, each with its own animated design. Major ones start 7 days early, and the normal look comes back afterwards."
      />
      <SpecialEventsBoard view={view} year={year} calendar={calendar.events} />
    </>
  );
}

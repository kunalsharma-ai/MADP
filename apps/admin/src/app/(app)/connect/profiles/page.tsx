import type { Metadata } from 'next';
import type { ConnectProfileOptions, ConnectTitleCheck } from '@madp/contracts';
import { api } from '@/lib/api';
import { NotReachable, Trouble, loadConnect } from '../load';
import { AttributeList, BadgeList, NetworkChoices, ProfileSwitches, TitleChecks } from '../profiles';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect profiles' };

export default async function ProfilesPage() {
  const { v, manage, connected } = await loadConnect();
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect profiles"
        description="Badges, the blue tick, profile details and the tabs of the People Network."
      />
      <div className="flex flex-col gap-5">
        {connected ? <Profiles canEdit={manage} /> : <NotReachable problem={v.connection.problem} />}
      </div>
    </>
  );
}

async function Profiles({ canEdit }: { canEdit: boolean }) {
  let options: ConnectProfileOptions;
  let checks: ConnectTitleCheck[] = [];
  try {
    [options, checks] = await Promise.all([
      api<ConnectProfileOptions>('/connect/profiles'),
      canEdit
        ? api<{ items: ConnectTitleCheck[] }>('/connect/profiles/checks').then((r) => r.items)
        : Promise.resolve([]),
    ]);
  } catch (e) {
    return <Trouble title="Profiles can’t be managed right now" error={e} />;
  }
  return (
    <>
      {canEdit ? <TitleChecks items={checks} /> : null}
      <ProfileSwitches
        key={JSON.stringify([options.badgesOn, options.customBadges, options.verificationOn])}
        o={options}
        ro={!canEdit}
      />
      <NetworkChoices
        key={JSON.stringify([options.segments, options.peopleFilters])}
        o={options}
        ro={!canEdit}
      />
      <AttributeList items={options.attributes} ro={!canEdit} />
      <BadgeList items={options.badges} ro={!canEdit} />
    </>
  );
}

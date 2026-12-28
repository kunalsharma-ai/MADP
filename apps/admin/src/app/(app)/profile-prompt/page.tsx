import type { Metadata } from 'next';
import type { ProfilePromptView } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { PageHeader } from '@/components/ui';
import { ProfilePromptEditor } from './editor';

export const metadata: Metadata = { title: 'Profile pop-up' };

export default async function ProfilePromptPage() {
  return (
    <>
      <PageHeader
        eyebrow="Panel"
        title="Profile pop-up"
        description="A member with even one required profile question left sees a friendly pop-up at login. One click takes them straight to that question. Every segment is off until you switch it on."
      />
      {await withPanel(async (brand) => {
        const view = await api<ProfilePromptView & { canEdit: boolean }>('/panel/profile-prompt');
        return <ProfilePromptEditor key={`${brand}:${view.updatedAt ?? ''}`} brand={brand} view={view} />;
      })}
    </>
  );
}

import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { SettingsForms, type SettingsData } from './settings-forms';

export const metadata: Metadata = { title: 'Support settings' };

export default async function SettingsPage() {
  const [s, ready, suggestions, meta] = await Promise.all([
    api<SettingsData>('/support/config/settings'),
    api<
      {
        id: string;
        title: string;
        body: string;
        panel: string;
        language: string;
        intentCode: string;
        active: boolean;
        uses: number;
      }[]
    >('/support/config/ready-replies'),
    api<
      {
        id: string;
        ticketId: number;
        panel: string;
        intentCode: string;
        keywords: string[];
        subject: string;
        body: string;
        note: string;
        createdAt: string;
      }[]
    >('/support/config/suggestions'),
    api<{ panels: { code: string; name: string }[] }>('/support/config/meta'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Support settings"
        description="Reply times, working hours, e-mail, each panel's signature and links, the keys panels use to send tickets, ready-made replies and agents' suggestions. E-mail to members stays off until a Super Admin saves the company's SMTP details and switches sending on."
      />
      <SubNav />
      <SettingsForms data={s} readyReplies={ready} suggestions={suggestions} panels={meta.panels} />
    </>
  );
}

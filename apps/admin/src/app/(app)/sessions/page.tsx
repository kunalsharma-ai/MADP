import type { Metadata } from 'next';
import type { AdminSessionRow, SessionPolicy } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SessionBoard } from './session-board';

export const metadata: Metadata = { title: 'Sessions & tokens' };

export default async function SessionsPage() {
  const [policy, sessions] = await Promise.all([
    api<SessionPolicy>('/security/session-policy'),
    api<AdminSessionRow[]>('/security/sessions'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Sessions & tokens"
        description="Decide how long people stay signed in to the console, see who is signed in now, and sign anyone out. Every change is saved in the audit log with its reason."
      />
      <SessionBoard policy={policy} sessions={sessions} />
    </>
  );
}

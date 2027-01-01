import type { Metadata } from 'next';
import type { ClAdmin } from '@madp/contracts';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { LegalEditor } from '../legal-editor';
import { NotReachable, Trouble, loadConnect } from '../load';

export const metadata: Metadata = { title: 'Terms and privacy' };

export default async function LegalPage() {
  const { v, manage, connected } = await loadConnect();
  let data: ClAdmin | null = null;
  let error: unknown;
  if (connected)
    try {
      data = await api<ClAdmin>('/connect/legal');
    } catch (e) {
      error = e;
    }
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="Terms and privacy"
        description="What people read and accept when they sign up: terms, Network offers, privacy policy and the words beside the box. On SampConnect and on SampTrek."
      />
      {!connected ? (
        <NotReachable problem={v.connection.problem} />
      ) : data ? (
        <LegalEditor data={data} ro={!manage} />
      ) : (
        <Trouble title="The texts can’t be shown right now" error={error} />
      )}
    </>
  );
}

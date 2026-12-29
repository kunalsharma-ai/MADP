import type { Metadata } from 'next';
import type { SessionUser } from '@madp/contracts';
import { api } from '@/lib/api';
import { Card, CardHeader, PageHeader } from '@/components/ui';
import { ReplayIntro } from './replay-intro';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'My account' };

export default async function AccountPage() {
  const me = await api<SessionUser>('/auth/me');
  return (
    <>
      <PageHeader
        eyebrow="My account"
        title={me.displayName}
        description={`${me.email} · two-factor ${me.mfaEnabled ? 'on' : 'not set up'}. Forgot your password, or lost your phone? Ask a Super Admin to reset it on the Users screen.`}
      />
      <div className="grid max-w-lg gap-4">
        <Card>
          <CardHeader
            title="Change password"
            hint="At least 12 characters. Your other sessions are signed out; this one stays."
          />
          <ChangePasswordForm />
        </Card>
        <Card>
          <CardHeader
            title="Welcome intro"
            hint="The film you saw at your first sign-in. About half a minute, and you can skip it."
          />
          <ReplayIntro />
        </Card>
      </div>
    </>
  );
}

import type { ReactNode } from 'react';
import type { SessionUser } from '@madp/contracts';
import { BenefitTabs } from '@/components/benefit-tabs';
import { BENEFIT_TABS, canOpen } from '@/components/nav';
import { api } from '@/lib/api';

export default async function BenefitsLayout({ children }: { children: ReactNode }) {
  const me = await api<SessionUser>('/auth/me');
  return (
    <>
      <BenefitTabs tabs={BENEFIT_TABS.filter((t) => canOpen(t, me))} />
      {children}
    </>
  );
}

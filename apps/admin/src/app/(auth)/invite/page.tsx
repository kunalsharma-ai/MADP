import type { Metadata } from 'next';
import { MadpLogo } from '@/components/madp-logo';
import { BrandSide } from '../brand-side';
import { InviteForm } from './invite-form';

export const metadata: Metadata = { title: 'Set your password', referrer: 'no-referrer' };

export default function InvitePage() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <BrandSide />
      <div className="flex flex-col items-center justify-center gap-8 px-6 py-16">
        <MadpLogo size={84} motion="draw" className="lg:hidden" />
        <InviteForm />
      </div>
    </div>
  );
}

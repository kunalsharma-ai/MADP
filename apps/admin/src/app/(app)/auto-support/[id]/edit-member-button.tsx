'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { PencilLine } from 'lucide-react';
import { setBrand } from '@/app/super-admin-actions';
import { btn } from '@/components/ui';

/**
 * "Change member details": picks the ticket's panel, then opens the member page with the Edit details form open and
 * the ticket number filled in, so a phone, e-mail or name change the member asked for is done from MADP with the
 * ticket in the audit entry (contract 1.9.0).
 */
export function EditMemberButton({
  panel,
  memberId,
  ticketNo,
  primary,
}: {
  panel: string;
  memberId: string;
  ticketNo: string;
  primary: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!/^[a-f0-9]{24}$/i.test(memberId)) return null;
  return (
    <button
      className={primary ? btn.primary : btn.secondary}
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setBrand(panel);
          router.push(
            `/members/${encodeURIComponent(memberId)}?edit=1&ticket=${encodeURIComponent(ticketNo)}`,
          );
        })
      }
    >
      <PencilLine className="size-3.5" aria-hidden /> Change member details
    </button>
  );
}

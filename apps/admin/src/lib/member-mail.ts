/** What MADP did about the member's mail after a merge, delete, hold, reactivate or restore. */
export interface MemberMail {
  queued: boolean;
  to?: string;
  skipped?: string;
  error?: string;
}

export function memberMailNote(m: MemberMail | undefined): string | undefined {
  if (!m) return undefined;
  if (m.queued) return `The mail to ${m.to} is queued; it goes out through Sending control.`;
  if (m.skipped === 'no_email') return 'No mail: the account has no e-mail address.';
  return 'The mail to the member could not be queued.';
}

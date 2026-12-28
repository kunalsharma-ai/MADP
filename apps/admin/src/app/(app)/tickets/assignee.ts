/** An admin a ticket can be assigned to: active, and their role can reply to tickets on this brand. */
export interface Assignee {
  email: string;
  name: string;
}

/** "you", the admin's name, or the stored e-mail when that person no longer has ticket access. */
export function assigneeLabel(email: string | null | undefined, assignees: Assignee[], me: string) {
  if (!email) return 'unassigned';
  const e = email.toLowerCase();
  if (e === me) return 'you';
  return assignees.find((a) => a.email === e)?.name ?? e;
}

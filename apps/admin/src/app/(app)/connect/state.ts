import type { ConnectAccountState } from '@madp/contracts';

/** What the state of an account is called in MADP. */
export const STATE: Record<ConnectAccountState, { name: string; hint: string }> = {
  listed: { name: 'Listed', hint: 'In the Network; everything is open' },
  waiting: { name: 'Not joined yet', hint: 'Has an account, not shown to anyone' },
  left: { name: 'Said no', hint: 'Said no to the notice, or deactivated SampConnect' },
  teen: { name: 'Teens', hint: 'A parent said yes: games and the support team only' },
  guardian: { name: 'Teens waiting', hint: 'Waiting for a parent’s yes' },
  suspended: { name: 'Suspended', hint: 'By a moderator' },
  off: { name: 'Closed', hint: 'Not active on any panel that is on, or deleted by the member' },
};

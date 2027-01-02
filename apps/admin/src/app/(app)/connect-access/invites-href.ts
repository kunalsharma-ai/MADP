import type { ConnectInviteState } from '@madp/contracts';

export interface InviteFilter {
  panel?: string;
  countries: string[];
  asked?: ConnectInviteState;
}
/** The address of "Teens & parents" with these filters on the parents to invite. */
export const invitesHref = (f: InviteFilter) =>
  `/connect-access?${new URLSearchParams({
    tab: 'teens',
    ...(f.asked ? { asked: f.asked } : {}),
    ...(f.panel ? { panel: f.panel } : {}),
    ...(f.countries.length ? { country: f.countries.join(',') } : {}),
  })}`;

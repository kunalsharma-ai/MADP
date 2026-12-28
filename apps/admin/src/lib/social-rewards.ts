import type { SocialRewardActivity, SocialRewardPlatform, SocialRewardStatus } from '@madp/contracts';

export const ACTIVITY: Record<SocialRewardActivity, { name: string; proof: string }> = {
  video: { name: 'Reel or video', proof: 'Public link' },
  post: { name: 'Original post', proof: 'Public link' },
  story: { name: 'Story', proof: 'Screenshot (link if there is one)' },
  subscribe: { name: 'Subscribe on YouTube', proof: 'Account name and screenshot' },
  follow: { name: 'Follow', proof: 'Account name and screenshot' },
  share: { name: 'Like or share', proof: 'Link or screenshot' },
};
export const PLATFORM: Record<SocialRewardPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X (Twitter)',
};
export const STATUS: Record<
  SocialRewardStatus,
  { name: string; tone: 'accent' | 'teal' | 'danger' | 'neutral' }
> = {
  submitted: { name: 'Submitted', tone: 'accent' },
  under_verification: { name: 'Under verification', tone: 'accent' },
  approved: { name: 'Approved', tone: 'teal' },
  reward_processing: { name: 'Reward processing', tone: 'teal' },
  credited: { name: 'Reward credited', tone: 'teal' },
  rejected: { name: 'Rejected', tone: 'danger' },
  resubmit: { name: 'Resubmission required', tone: 'neutral' },
};

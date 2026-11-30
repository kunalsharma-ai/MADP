import type { TeenRegistrationStatus } from '@madp/contracts';

/** Plain words for each registration status (shared by the page and the client list). */
export const LABEL: Record<TeenRegistrationStatus, string> = {
  initial_registration: 'Initial registration',
  pending_guardian_approval: 'Waiting for guardian',
  guardian_approved: 'Guardian approved',
  pending_onboarding: 'Guardian onboarding',
  pending_consent: 'Guardian consent',
  manual_review: 'Manual review',
  pending_password: 'Teen password',
  active: 'Active',
  rejected: 'Rejected',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

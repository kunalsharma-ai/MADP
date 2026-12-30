import 'server-only';
import { cache } from 'react';
import type { BenefitDesk } from '@madp/contracts';
import { api } from '@/lib/api';

export { canIn } from '../library/load';
/** Rewards & Benefits as it is set now; read once per request. */
export const loadBenefits = cache(() => api<BenefitDesk>('/benefits'));

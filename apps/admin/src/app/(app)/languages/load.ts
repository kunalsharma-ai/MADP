import 'server-only';
import { cache } from 'react';
import type { LuDesk } from '@madp/contracts';
import { api } from '@/lib/api';

export { canIn } from '../library/load';
/** The languages, their numbers and the switches; read once per request. */
export const loadDesk = cache(() => api<LuDesk>('/languages'));
export const EYEBROW = 'SampConnect · Language Universe';

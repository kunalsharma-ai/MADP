import 'server-only';
import { cache } from 'react';
import type { LibraryDesk, SessionUser } from '@madp/contracts';
import { may } from '@/lib/access';
import { api } from '@/lib/api';

/** The library and what this admin may do in one of its sections; read once per request. */
export const loadDesk = cache(() => api<LibraryDesk>('/library'));
export const canIn = async (section: string) => {
  const me = await api<SessionUser>('/auth/me');
  return {
    create: may(me, section, 'create'),
    edit: may(me, section, 'edit'),
    delete: may(me, section, 'delete'),
    manage: may(me, section, 'manage'),
  };
};

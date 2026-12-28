'use server';

import type { RevealedValue, RevealVia } from '@madp/contracts';
import { api } from '@/lib/api';
import { attempt } from '@/lib/attempt';

/** Which masked value to open. `brand` names the panel on screens that show several panels at once. */
export type RevealTarget =
  | { type: 'member'; id: string; field: 'email' | 'phone' | 'guardianEmail'; brand?: string }
  | { type: 'ticket'; id: string; field: 'email' | 'phone' }
  | { type: 'guardian'; id: string; status: string; teen: string }
  | { type: 'person'; id: string; identity: string; field: 'email' | 'phone' | 'dob' };

const e = encodeURIComponent;

/** One full value, for one reason. The API checks the permission and writes the audit entry before it answers. */
export async function revealAction(target: RevealTarget, reason: string, via: RevealVia) {
  return attempt(async (): Promise<RevealedValue> => {
    const post = <T>(path: string, json: unknown, brand?: string) =>
      api<T>(path, { method: 'POST', json, ...(brand ? { headers: { 'x-madp-brand': brand } } : {}) });
    switch (target.type) {
      case 'member': {
        const r = await post<{ values: Record<string, unknown> }>(
          `/panel/members/${e(target.id)}/unmask`,
          { fields: [target.field], reason, via },
          target.brand,
        );
        const v = r.values[target.field];
        return { value: v ? String(v) : null };
      }
      case 'ticket':
        return post(`/panel/tickets/${e(target.id)}/reveal`, { field: target.field, reason, via });
      case 'guardian':
        return post(`/panel/teens/registrations/${e(target.id)}/reveal`, {
          reason,
          via,
          status: target.status,
          teen: target.teen,
        });
      case 'person':
        return post(`/panellists/${e(target.id)}/identities/${e(target.identity)}/reveal`, {
          field: target.field,
          reason,
          via,
        });
    }
  });
}

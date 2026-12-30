import 'server-only';
import { cache } from 'react';
import type { ConnectOverview, SessionUser } from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import { Card, EmptyState } from '@/components/ui';

/** SampConnect as MADP sees it, and what this admin may do on the screen they are on. Read once per request. */
export const loadConnect = cache(async () => {
  const [v, me] = await Promise.all([api<ConnectOverview>('/connect'), api<SessionUser>('/auth/me')]);
  return {
    v,
    connected: v.connection.keySet && v.connection.reachable,
    manage: me.permissions.includes('connect.manage'),
    moderate: me.permissions.includes('connect.moderate'),
  };
});

export function NotReachable({ problem }: { problem: string | null | undefined }) {
  return (
    <Card>
      <EmptyState title="SampConnect is not reachable">
        {problem ?? 'Paste its code in SampConnect → Settings & log first.'}
      </EmptyState>
    </Card>
  );
}

/** A screen SampConnect could not fill: what it said, instead of an error page. */
export function Trouble({ title, error }: { title: string; error: unknown }) {
  if (!(error instanceof ApiError)) throw error;
  return (
    <Card>
      <EmptyState title={title}>{error.message}</EmptyState>
    </Card>
  );
}

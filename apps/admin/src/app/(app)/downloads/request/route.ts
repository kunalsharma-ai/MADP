import { DOWNLOAD_REASON_HEADER } from '@madp/contracts';
import { apiRaw } from '@/lib/api';

/**
 * Every download button posts here. The API makes the file, keeps it encrypted and waits for a second admin; nothing
 * comes back but the request's id. `target` names one export route, so the browser can't reach any other.
 */
const ID = /^[0-9a-f-]{36}$/i;
type Body = { target?: unknown; reason?: unknown; [k: string]: unknown };

function route(b: Body): { path: string; json?: unknown } | null {
  const { target, reason, ...rest } = b;
  switch (target) {
    case 'table':
    case 'document':
    case 'text':
      return { path: `/files/export/${target}`, json: rest };
    case 'members':
      return { path: '/member-bulk/export', json: { ...rest, reason } };
    case 'question-bank':
      return { path: rest.format === 'xlsx' ? '/panel/qb/export/xlsx' : '/panel/qb/export' };
    case 'privacy':
      return typeof rest.id === 'string' && ID.test(rest.id)
        ? { path: `/privacy/requests/${rest.id}/export` }
        : null;
    case 'network-template':
      return /^(members|answers|questions)$/.test(String(rest.kind))
        ? { path: `/networks/template/${String(rest.kind)}` }
        : null;
    case 'languages':
      return { path: '/languages/export', json: rest };
    case 'audit':
      return { path: `/audit/export?${new URLSearchParams(String(rest.query ?? ''))}` };
    case 'report': {
      const key = String(rest.key);
      if (!/^[a-z0-9_]+$/.test(key)) return null;
      const qs = new URLSearchParams();
      for (const k of ['format', 'panel', 'from', 'to']) {
        const v = rest[k];
        if (typeof v === 'string' && /^[a-z0-9_-]+$/i.test(v)) qs.set(k, v);
      }
      return { path: `/reports/${key}/export?${qs}` };
    }
    default:
      return null;
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const to = body && route(body);
  if (!to) return Response.json({ message: 'Bad request' }, { status: 400 });
  const res = await apiRaw(to.path, to.json, {
    headers: { [DOWNLOAD_REASON_HEADER]: encodeURIComponent(String(body.reason ?? '')) },
  });
  const b = (await res.json().catch(() => ({}))) as { message?: string; problems?: string[] };
  if (res.ok) return Response.json(b, { status: res.status });
  const msg = b.problems?.length
    ? `${b.message ?? 'Refused'}: ${b.problems.join('; ')}`
    : (b.message ?? res.statusText);
  return Response.json(
    { message: res.status === 401 ? 'Your session ended. Sign in again.' : msg },
    { status: res.status },
  );
}

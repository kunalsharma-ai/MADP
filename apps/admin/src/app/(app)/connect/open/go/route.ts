import { api, ApiError } from '@/lib/api';
import { OPEN_PROBLEMS } from '../problems';

const to = (location: string) =>
  new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  });

/** Makes a one-use address for the signed-in admin and goes there; a problem goes back to the page that explains it. */
export async function GET() {
  try {
    const { url } = await api<{ url: string }>('/connect/open', { method: 'POST', json: {} });
    return to(url);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    const code = e.status === 403 ? 'no_rights' : e.status === 504 ? 'connect_timeout' : (e.code ?? 'other');
    return to(`/connect/open?problem=${Object.hasOwn(OPEN_PROBLEMS, code) ? code : 'other'}`);
  }
}

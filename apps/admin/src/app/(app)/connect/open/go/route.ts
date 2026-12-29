import { api, ApiError } from '@/lib/api';

/** Makes a one-use address for the signed-in admin and goes there. Opened in a new tab by the page beside it. */
export async function GET() {
  try {
    const { url } = await api<{ url: string }>('/connect/open', { method: 'POST', json: {} });
    return new Response(null, {
      status: 303,
      headers: { location: url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
    });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return new Response(`SampConnect can't open right now: ${e.message}`, {
      status: e.status,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}

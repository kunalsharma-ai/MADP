import 'server-only';
import { apiRaw } from '@/lib/api';

const IMAGE = /^image\/(png|jpeg|webp|gif)$/;

/**
 * The screenshot a member sent with a social follow or a social reward (`screen` is the API's name of the list). MADP's
 * API reads it from the panel over the panel token (the browser never sees a panel address or token), checks it is an
 * image of 5 MB at most, and audits the look.
 */
export async function panelShot(
  screen: 'social-follows' | 'social-rewards',
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const brand = new URL(req.url).searchParams.get('brand') ?? undefined;
  if (!/^[a-f0-9]{24}$/i.test(id) || (brand !== undefined && !/^[a-z][a-z0-9_]{1,15}$/.test(brand)))
    return new Response('Bad request', { status: 400 });
  let r: Response;
  try {
    r = await apiRaw(`/panel/${screen}/${id}/screenshot`, undefined, { brand, timeoutMs: 30_000 });
  } catch {
    return new Response('The panel did not answer in time', { status: 504 });
  }
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !IMAGE.test(type))
    return new Response('Not available', { status: r.ok ? 415 : r.status === 401 ? 403 : r.status });
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'content-disposition': r.headers.get('content-disposition') ?? 'inline',
    },
  });
}

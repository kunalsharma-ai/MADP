import { apiRaw } from '@/lib/api';

/** A picture or video of a community post, through MADP's API; a video plays in parts. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/.test(id)) return new Response('Bad request', { status: 400 });
  const range = req.headers.get('range');
  const r = await apiRaw(`/connect/community-posts/media/${id}`, undefined, {
    headers: range ? { range } : {},
  });
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm))$/.test(type)) {
    await r.body?.cancel();
    return new Response('Not available', { status: r.ok ? 415 : r.status });
  }
  const headers = new Headers({
    'content-type': type,
    // A file never changes under its id.
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  });
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = r.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(r.body, { status: r.status, headers });
}

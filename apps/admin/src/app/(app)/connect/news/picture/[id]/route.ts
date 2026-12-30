import { apiRaw } from '@/lib/api';

/** The picture of a story of ours, through MADP's API. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/.test(id)) return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/connect/news/own/pictures/${id}`);
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^image\/(png|jpeg|webp|avif)$/.test(type)) {
    await r.body?.cancel();
    return new Response('Not available', { status: r.ok ? 415 : r.status });
  }
  return new Response(r.body, {
    headers: {
      'content-type': type,
      // A picture never changes under its id.
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}

import { apiRaw } from '@/lib/api';

/** A picture or video of a post in Connect, through MADP's API: the console loads nothing from other sites. */
export async function GET(_: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(key)) return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/connect/media/${key}`);
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^(image\/(png|jpeg|webp)|video\/mp4)$/.test(type))
    return new Response('Not available', { status: r.ok ? 415 : r.status });
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
}

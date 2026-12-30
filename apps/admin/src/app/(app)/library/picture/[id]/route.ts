import { apiRaw } from '@/lib/api';

/** A cover or a page of a book, through MADP's API: the console loads nothing from other sites. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/library/pictures/${id}`);
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type))
    return new Response('Not available', { status: r.ok ? 415 : r.status });
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'cache-control': 'private, max-age=86400',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
}

import { apiRaw } from '@/lib/api';

/** A file a member sent to the support team in SampConnect. The API checks the permission and audits the look. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await ctx.params;
  const chat = decodeURIComponent(id);
  if (!/^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/.test(chat) || !/^[A-Za-z0-9-]{8,64}$/.test(file))
    return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/connect/support/${encodeURIComponent(chat)}/files/${file}`);
  if (!r.ok) return new Response('Not available', { status: r.status });
  const type = r.headers.get('content-type') ?? 'application/octet-stream';
  const picture = /^image\/(png|jpeg|webp)$/.test(type);
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      // anything but a picture is saved, never opened in the console
      'content-disposition': picture
        ? 'inline'
        : (r.headers.get('content-disposition') ?? 'attachment').replace(/^inline/, 'attachment'),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}

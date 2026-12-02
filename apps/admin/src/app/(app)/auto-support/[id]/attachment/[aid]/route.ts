import { apiRaw } from '@/lib/api';

const IMAGE = /^image\/(png|jpeg|webp)$/;

/** A member's screenshot on a support ticket. The API checks the permission and audits the view. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await ctx.params;
  if (!/^\d{1,12}$/.test(id) || !/^[0-9a-f-]{36}$/i.test(aid))
    return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/support/desk/tickets/${id}/attachments/${aid}`);
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !IMAGE.test(type))
    return new Response('Not available', { status: r.status === 404 ? 404 : 403 });
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'",
    },
  });
}

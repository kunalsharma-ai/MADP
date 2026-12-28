import { apiRaw } from '@/lib/api';

/** Hands over an approved file, once. POST, so a prefetch or link preview can't use it up. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ message: 'Bad request' }, { status: 400 });
  const res = await apiRaw(`/downloads/${id}/file`, {});
  if (!res.ok) {
    const b = (await res.json().catch(() => ({}))) as { message?: string };
    return Response.json({ message: b.message ?? 'The download did not work' }, { status: res.status });
  }
  return new Response(res.body, {
    headers: {
      'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': res.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'no-store',
    },
  });
}

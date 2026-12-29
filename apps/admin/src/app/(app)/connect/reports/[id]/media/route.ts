import type { NextRequest } from 'next/server';
import { apiRaw } from '@/lib/api';

/** The photo or video of a reported status, through MADP's API, which checks the permission and audits the look. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const status = req.nextUrl.searchParams.get('status') ?? 'open';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || !/^(open|actioned|dismissed)$/.test(status))
    return new Response('Bad request', { status: 400 });
  const r = await apiRaw(`/connect/reports/${id}/media?status=${status}`);
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm|quicktime))$/.test(type))
    return new Response('Not available', { status: r.ok ? 415 : r.status });
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}

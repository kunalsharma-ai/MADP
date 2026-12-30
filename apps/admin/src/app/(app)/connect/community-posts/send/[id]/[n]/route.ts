import { CP_PIECE_BYTES } from '@madp/contracts';
import { apiPiece } from '@/lib/api';

/** One part of a picture or video for a community post, on its way to SampConnect; each is under 1 MB. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (req.headers.get('x-madp-upload') !== '1' || !/^[a-f0-9]{24}$/.test(id) || !/^\d{1,4}$/.test(n))
    return refuse('Bad request', 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > CP_PIECE_BYTES) return refuse('This part is too large', 413);
  try {
    const r = await apiPiece(`/connect/community-posts/media/${id}/pieces/${n}`, bytes);
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

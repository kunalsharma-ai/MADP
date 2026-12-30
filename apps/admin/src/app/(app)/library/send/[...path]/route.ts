import { LIBRARY_PIECE_BYTES } from '@madp/contracts';
import { apiSend } from '@/lib/api';

const WHERE = /^[A-Za-z0-9._~-]{1,80}\/(pieces\/\d{1,4}|pages\/\d{1,4}|cover|art)$/;

/** Pages, covers and pieces of files on their way to the library; each is under 1 MB (lib/library-files.ts). */
export async function POST(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join('/');
  const set = new URL(req.url).searchParams.get('set') ?? '';
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (req.headers.get('x-madp-upload') !== '1' || !WHERE.test(path) || !/^[\w-]{0,60}$/.test(set))
    return refuse('Bad request', 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > LIBRARY_PIECE_BYTES + 100_000) return refuse('This part is too large', 413);
  try {
    const r = await apiSend(`/library/books/${path}${set ? `?set=${set}` : ''}`, bytes);
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

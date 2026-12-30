import { CN_PICTURE_BYTES } from '@madp/contracts';
import { apiPiece } from '@/lib/api';

/** The picture of a story of ours, on its way to SampConnect: one small file, made ready in the browser. */
export async function POST(req: Request) {
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  const q = new URL(req.url).searchParams;
  const [w, h] = [q.get('w') ?? '', q.get('h') ?? ''];
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (req.headers.get('x-madp-upload') !== '1' || !/^\d{1,5}$/.test(w) || !/^\d{1,5}$/.test(h))
    return refuse('Bad request', 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > CN_PICTURE_BYTES) return refuse('This picture is too large', 413);
  try {
    const r = await apiPiece(`/connect/news/own/pictures?w=${w}&h=${h}`, bytes);
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

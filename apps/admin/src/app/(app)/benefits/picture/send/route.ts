import { BENEFIT_PICTURE_BYTES } from '@madp/contracts';
import { apiSend } from '@/lib/api';

/** A picture on its way to Rewards & Benefits; the browser made it small enough before (lib.tsx). */
export async function POST(req: Request) {
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (req.headers.get('x-madp-upload') !== '1') return refuse('Bad request', 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > BENEFIT_PICTURE_BYTES) return refuse('A picture can be up to 900 KB', 413);
  try {
    const r = await apiSend('/benefits/pictures', bytes);
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

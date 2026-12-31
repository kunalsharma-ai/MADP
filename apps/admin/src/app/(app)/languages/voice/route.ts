import { LU_AUDIO_BYTES, LuAudioAdd } from '@madp/contracts';
import { apiSend } from '@/lib/api';

/** A recording on its way to SampConnect, under 1 MB. */
export async function POST(req: Request) {
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (req.headers.get('x-madp-upload') !== '1') return refuse('Bad request', 400);
  const q = LuAudioAdd.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return refuse(q.error.issues[0]!.message, 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > LU_AUDIO_BYTES) return refuse('Use a recording under 900 KB', 413);
  try {
    const r = await apiSend(`/languages/audio?${new URLSearchParams(q.data)}`, bytes);
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

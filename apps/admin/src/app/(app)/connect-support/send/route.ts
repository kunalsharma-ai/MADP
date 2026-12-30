import { CONNECT_SUPPORT_FILE_BYTES } from '@madp/contracts';
import { apiSend } from '@/lib/api';

/** A file on its way to a support chat, or to the message to everybody (../files.ts). The API checks the right. */
export async function POST(req: Request) {
  const q = new URL(req.url).searchParams;
  const chat = q.get('chat') ?? '';
  const name = (q.get('name') ?? '').trim().slice(0, 200);
  const refuse = (message: string, status: number) => Response.json({ message }, { status });
  // The session cookie never travels from another site (SameSite=Strict); this refuses a plain form as well.
  if (
    req.headers.get('x-madp-upload') !== '1' ||
    !name ||
    !/^(everybody|[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128})$/.test(chat)
  )
    return refuse('Bad request', 400);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > CONNECT_SUPPORT_FILE_BYTES) return refuse('Files can be up to 1 MB.', 413);
  const to = chat === 'everybody' ? 'broadcasts' : `support/${encodeURIComponent(chat)}`;
  try {
    const r = await apiSend(`/connect/${to}/files?name=${encodeURIComponent(name)}`, bytes, { brand: true });
    return new Response(await r.text(), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return refuse('MADP took too long to answer. Try again in a minute.', 504);
  }
}

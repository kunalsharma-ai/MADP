import { apiRaw } from '@/lib/api';
import { giveFile } from '../../../give';

/** A file a member sent to the support team in SampConnect. The API checks the permission and audits the look. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await ctx.params;
  const chat = decodeURIComponent(id);
  if (!/^[a-z][a-z0-9-]{1,23}:[^\s/?#]{1,128}$/.test(chat) || !/^[A-Za-z0-9-]{8,64}$/.test(file))
    return new Response('Bad request', { status: 400 });
  return giveFile(await apiRaw(`/connect/support/${encodeURIComponent(chat)}/files/${file}`));
}

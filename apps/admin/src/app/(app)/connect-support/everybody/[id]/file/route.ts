import { apiRaw } from '@/lib/api';
import { giveFile } from '../../../give';

/** The file of a message to everybody. The API checks the right. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return new Response('Bad request', { status: 400 });
  return giveFile(await apiRaw(`/connect/broadcasts/${id}/file`));
}

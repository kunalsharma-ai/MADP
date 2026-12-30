import 'server-only';

/** A file from SampConnect for the admin's browser: pictures are shown, everything else is saved, never opened here. */
export async function giveFile(r: Response): Promise<Response> {
  if (!r.ok) return new Response('Not available', { status: r.status });
  const type = r.headers.get('content-type') ?? 'application/octet-stream';
  const picture = /^image\/(png|jpeg|webp)$/.test(type);
  return new Response(await r.arrayBuffer(), {
    headers: {
      'content-type': type,
      'content-disposition': picture
        ? 'inline'
        : (r.headers.get('content-disposition') ?? 'attachment').replace(/^inline/, 'attachment'),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}

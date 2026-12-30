import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';

/** The bytes of one request that is a file or a piece of one. */
export async function rawBody(req: Request, max: number): Promise<Uint8Array> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    // the rest is read and dropped, so the answer still arrives
    if (size <= max) parts.push(c);
  }
  if (size > max) throw new PayloadTooLargeException('This is larger than 1 MB');
  if (!size) throw new BadRequestException('Nothing has arrived');
  return new Uint8Array(Buffer.concat(parts));
}

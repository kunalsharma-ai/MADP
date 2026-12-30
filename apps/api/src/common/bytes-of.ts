import { PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';

/** The raw bytes a request brings, up to `most`. */
export async function bytesOf(req: Request, most: number): Promise<Uint8Array> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > most) throw new PayloadTooLargeException('This part is too large');
    parts.push(c);
  }
  return new Uint8Array(Buffer.concat(parts));
}

import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CnControl,
  CnItem,
  CnItemChange,
  CnItemsQuery,
  CnSourceAdd,
  CnStoriesPage,
  CnStoriesQuery,
  CnStory,
  CnStoryChange,
  CnStorySave,
  CnTried,
  CnTry,
} from '@madp/contracts';
import type { z } from 'zod';
import { Connect } from './connect.service.js';

const AT = 'news';
/** A feed is read once before it is added. */
const READ_MS = 45_000;

/** Daily News, kept in SampConnect; MADP only sends and asks. */
@Injectable()
export class ConnectNews {
  constructor(private readonly connect: Connect) {}

  private ask<T>(by: string, method: string, path: string, body?: unknown, wait?: number): Promise<T> {
    return this.connect.ask<T>(by, method, `${AT}${path}`, body, wait);
  }

  control(by: string): Promise<CnControl> {
    return this.ask(by, 'GET', '');
  }
  async run(by: string): Promise<void> {
    await this.ask(by, 'POST', '/run');
  }
  try(by: string, b: CnTry): Promise<CnTried> {
    return this.ask(by, 'POST', '/try', b, READ_MS);
  }
  addSource(by: string, b: z.output<typeof CnSourceAdd>): Promise<CnControl> {
    return this.ask(by, 'POST', '/sources', b, READ_MS);
  }
  switchSource(by: string, id: string, on: boolean): Promise<CnControl> {
    return this.ask(by, 'PATCH', `/sources/${id}`, { on });
  }
  dropSource(by: string, id: string): Promise<CnControl> {
    return this.ask(by, 'DELETE', `/sources/${id}`);
  }
  items(by: string, q: CnItemsQuery): Promise<CnItem[]> {
    return this.ask(by, 'GET', `/stories?${new URLSearchParams({ q: q.q, page: String(q.page - 1) })}`);
  }
  async changeItem(by: string, id: string, b: CnItemChange): Promise<void> {
    await this.ask(by, 'PATCH', `/stories/${id}`, b);
  }

  stories(by: string, q: CnStoriesQuery): Promise<CnStoriesPage> {
    const s = new URLSearchParams({ state: q.state, q: q.q, page: String(q.page - 1) });
    return this.ask(by, 'GET', `/own?${s}`);
  }
  save(by: string, id: string | null, b: z.output<typeof CnStorySave>): Promise<CnStory> {
    return id ? this.ask(by, 'PUT', `/own/${id}`, b) : this.ask(by, 'POST', '/own', b);
  }
  change(by: string, id: string, b: CnStoryChange): Promise<CnStory> {
    return this.ask(by, 'PATCH', `/own/${id}`, b);
  }
  async remove(by: string, id: string): Promise<void> {
    await this.ask(by, 'DELETE', `/own/${id}`);
  }
  addPicture(by: string, size: { w: number; h: number }, bytes: Uint8Array): Promise<{ id: string }> {
    return this.ask(by, 'POST', `/own/pictures?w=${size.w}&h=${size.h}`, bytes);
  }
  async picture(by: string, id: string): Promise<globalThis.Response> {
    const r = await this.connect.file(by, `${AT}/own/pictures/${id}`);
    if (!r) throw new NotFoundException('Picture not found');
    return r;
  }
}

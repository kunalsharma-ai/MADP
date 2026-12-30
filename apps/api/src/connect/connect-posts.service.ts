import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CpCommentsPage,
  CpCommunity,
  CpCommunitySave,
  CpMediaStart,
  CpPost,
  CpPostChange,
  CpPostSave,
  CpPostsPage,
  CpPostsQuery,
  CpReach,
  CpSettings,
} from '@madp/contracts';
import type { z } from 'zod';
import { Connect } from './connect.service.js';

const AT = 'community-posts';
/** Putting a large file together takes SampConnect a while. */
const FINISH_MS = 45_000;

/** Community Posts, kept in SampConnect; MADP only sends and asks. Member types travel as neutral codes. */
@Injectable()
export class ConnectPosts {
  constructor(private readonly connect: Connect) {}

  private ask<T>(by: string, method: string, path: string, body?: unknown, wait?: number): Promise<T> {
    return this.connect.ask<T>(by, method, `${AT}${path}`, body, wait);
  }

  list(by: string, q: CpPostsQuery): Promise<CpPostsPage> {
    const s = new URLSearchParams({
      state: q.state,
      q: q.q,
      sort: q.sort,
      page: String(q.page),
      ...(q.community ? { community: q.community } : {}),
    });
    return this.ask(by, 'GET', `?${s}`);
  }
  get(by: string, id: string): Promise<CpPost> {
    return this.ask(by, 'GET', `/${id}`);
  }
  save(by: string, id: string | null, b: z.output<typeof CpPostSave>): Promise<CpPost> {
    return id ? this.ask(by, 'PUT', `/${id}`, b) : this.ask(by, 'POST', '', b);
  }
  async change(by: string, id: string, b: CpPostChange): Promise<void> {
    await this.ask(by, 'PATCH', `/${id}`, b);
  }
  remove(by: string, ids: string[]): Promise<{ deleted: number }> {
    return this.ask(by, 'POST', '/delete', { ids }, FINISH_MS);
  }
  reach(by: string, b: CpReach): Promise<{ members: number }> {
    return this.ask(by, 'POST', '/reach', b, FINISH_MS);
  }

  async communities(by: string): Promise<CpCommunity[]> {
    const [codes, list] = await Promise.all([
      this.connect.segmentCodes(),
      this.ask<(CpCommunity & { groups: string[] })[]>(by, 'GET', '/communities'),
    ]);
    const key = new Map([...codes].map(([k, code]) => [code, k]));
    return list.map(({ groups, ...c }) => ({
      ...c,
      segments: groups.flatMap((g) => key.get(g) ?? []),
    }));
  }
  async saveCommunity(by: string, id: string | null, b: z.output<typeof CpCommunitySave>): Promise<void> {
    const { segments, ...c } = b;
    const codes = await this.connect.segmentCodes();
    const groups = segments.map((k) => {
      const code = codes.get(k);
      if (!code) throw new NotFoundException('This member type is not in SampConnect');
      return code;
    });
    await this.ask(by, id ? 'PUT' : 'POST', `/communities${id ? `/${id}` : ''}`, { ...c, groups });
  }
  async order(by: string, ids: string[]): Promise<void> {
    await this.ask(by, 'PUT', '/communities/order', { ids });
  }
  async dropCommunity(by: string, id: string): Promise<void> {
    await this.ask(by, 'DELETE', `/communities/${id}`);
  }

  settings(by: string): Promise<CpSettings> {
    return this.ask(by, 'GET', '/settings');
  }
  async saveSettings(by: string, patch: Partial<CpSettings>): Promise<void> {
    await this.ask(by, 'PATCH', '/settings', patch);
  }

  startMedia(by: string, b: z.output<typeof CpMediaStart>): Promise<{ mediaId: string; pieces: number }> {
    return this.ask(by, 'POST', '/media', b);
  }
  async putPiece(by: string, id: string, n: string, bytes: Uint8Array): Promise<void> {
    await this.ask(by, 'PUT', `/media/${id}/pieces/${n}`, bytes);
  }
  finishMedia(by: string, id: string): Promise<{ mediaId: string }> {
    return this.ask(by, 'POST', `/media/${id}/finish`, undefined, FINISH_MS);
  }
  async media(by: string, id: string, range?: string): Promise<globalThis.Response> {
    const r = await this.connect.file(by, `${AT}/media/${id}`, range);
    if (!r) throw new NotFoundException('File not found');
    return r;
  }

  async comments(by: string, id: string, before?: string): Promise<CpCommentsPage> {
    const r = await this.ask<CpCommentsPage>(
      by,
      'GET',
      `/${id}/comments${before ? `?before=${before}` : ''}`,
    );
    return {
      next: r.next,
      items: r.items.map(({ commentId, name, text, at }) => ({ commentId, name, text, at })),
    };
  }
  async dropComment(by: string, id: string): Promise<void> {
    await this.ask(by, 'DELETE', `/comments/${id}`);
  }
}

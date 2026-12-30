import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type {
  BrandSelection,
  ConnectBroadcast,
  ConnectBroadcastPage,
  ConnectBroadcastReach,
  ConnectBroadcastSend,
  ConnectSupportAdmin,
  ConnectSupportChat,
  ConnectSupportFile,
  ConnectSupportList,
  ConnectSupportPage,
  ConnectSupportReply,
  ConnectSupportState,
  ConnectSupportThread,
  PanelCode,
} from '@madp/contracts';
import { mayOn } from '../auth/access.js';
import { AuthService } from '../auth/auth.service.js';
import { Database } from '../db/database.js';
import { adminUsers } from '../db/schema.js';
import { connectPanelId } from './connect-people.js';
import { Connect, idOf } from './connect.service.js';

type RemoteChat = Omit<ConnectSupportChat, 'memberId' | 'assignedTo'> & {
  externalUserId: string;
  assignedTo?: string | null;
};
type RemoteThread = RemoteChat & Pick<ConnectSupportThread, 'messages' | 'before' | 'seenAt'>;
type RemoteBroadcast = Omit<ConnectBroadcast, 'mine'>;

const TEAM_MS = 60_000;
const chatPath = (id: string, rest = '') => `support/${encodeURIComponent(id)}${rest}`;

/**
 * The support chats of SampConnect and the message to everybody in them (docs of SampConnect: panel-network.md →
 * Support chat). Everything is read and written there; MADP keeps no copy.
 */
@Injectable()
export class ConnectSupport {
  private readonly teams = new Map<PanelCode, { at: number; team: ConnectSupportAdmin[] }>();

  constructor(
    private readonly connect: Connect,
    private readonly auth: AuthService,
    private readonly database: Database,
  ) {}

  /** MADP's code of a panel SampConnect names. */
  private code = (panel: string): PanelCode => this.connect.supportPanels('all').get(panel) ?? panel;

  private async chats(rows: RemoteChat[]): Promise<ConnectSupportChat[]> {
    const names = await this.connect.adminNames(rows.map((c) => c.assignedTo ?? null));
    return rows.map((c) => {
      const to = c.assignedTo ? idOf(c.assignedTo) : null;
      return {
        chatId: c.chatId,
        panel: this.code(c.panel),
        memberId: c.externalUserId,
        displayName: c.displayName,
        state: c.state,
        waiting: c.waiting,
        unread: c.unread,
        last: c.last,
        // an older SampConnect says nothing about these
        waitingSince: c.waitingSince ?? null,
        late: c.late ?? false,
        assignedTo: to ? { id: to, name: names.get(to) ?? 'A former admin' } : null,
      };
    });
  }

  async list(actor: string, brand: BrandSelection, q: ConnectSupportList): Promise<ConnectSupportPage> {
    const query = new URLSearchParams({
      state: q.state,
      page: String(q.page),
      panels: [...this.connect.supportPanels(brand).keys()].join(','),
      ...(q.q ? { q: q.q } : {}),
      ...(q.who === 'all' ? {} : { assignedTo: q.who === 'me' ? actor : 'none' }),
    });
    const c = await this.connect.client();
    const r = await c.admin<Omit<ConnectSupportPage, 'items'> & { items: RemoteChat[] }>(
      actor,
      'GET',
      `support?${query}`,
    );
    return { ...r, counts: { ...r.counts, late: r.counts.late ?? 0 }, items: await this.chats(r.items) };
  }

  /** Active admins who may answer on this panel. Kept for a minute: an open chat asks again and again. */
  async team(panel: PanelCode): Promise<ConnectSupportAdmin[]> {
    const known = this.teams.get(panel);
    if (known && Date.now() - known.at < TEAM_MS) return known.team;
    const admins = await this.database.db
      .select({ id: adminUsers.id, name: adminUsers.displayName })
      .from(adminUsers)
      .where(and(eq(adminUsers.isActive, true), isNull(adminUsers.deletedAt)));
    const may = await Promise.all(
      admins.map(async (a) =>
        mayOn(await this.auth.accessOf(a.id), panel, { section: 'connect_support', action: 'edit' }),
      ),
    );
    const team = admins.filter((_, i) => may[i]).sort((a, b) => a.name.localeCompare(b.name));
    this.teams.set(panel, { at: Date.now(), team });
    return team;
  }

  /** Opening a chat marks it read for the team. */
  async thread(actor: string, panel: PanelCode, id: string, before?: string): Promise<ConnectSupportThread> {
    const c = await this.connect.client();
    const r = await c.admin<RemoteThread>(
      actor,
      'GET',
      chatPath(id, before ? `?before=${encodeURIComponent(before)}` : ''),
    );
    const [names, team, [chat]] = await Promise.all([
      this.connect.adminNames(r.messages.map((m) => m.by)),
      this.team(panel),
      this.chats([r]),
    ]);
    return {
      ...chat!,
      messages: r.messages.map((m) => ({
        ...m,
        line: m.line ?? m.text,
        by: m.by ? (names.get(idOf(m.by)) ?? 'Team') : null,
      })),
      before: r.before,
      seenAt: r.seenAt,
      team,
      me: actor,
    };
  }

  async reply(actor: string, id: string, body: ConnectSupportReply) {
    await (await this.connect.client()).admin(actor, 'POST', chatPath(id, '/messages'), body);
  }

  async change(actor: string, panel: PanelCode, id: string, body: ConnectSupportState) {
    if (body.assignedTo && !(await this.team(panel)).some((a) => a.id === body.assignedTo))
      throw new ForbiddenException('This admin can’t answer chats of this panel');
    await (await this.connect.client()).admin(actor, 'PATCH', chatPath(id), body);
  }

  async addFile(actor: string, id: string, name: string, bytes: Uint8Array): Promise<ConnectSupportFile> {
    const path = chatPath(id, `/files?name=${encodeURIComponent(name)}`);
    return (await this.connect.client()).admin(actor, 'POST', path, bytes);
  }

  async mark(actor: string, id: string, message: string, what: 'reaction' | 'vote', body: object) {
    await (
      await this.connect.client()
    ).admin(actor, 'PUT', chatPath(id, `/messages/${message}/${what}`), body);
  }

  file = (actor: string, id: string, file: string) => this.download(actor, chatPath(id, `/files/${file}`));
  private async download(actor: string, path: string) {
    const f = await (await this.connect.client()).supportFile(actor, path);
    if (!f) throw new NotFoundException('This file is not available');
    return f;
  }

  // ---- to everybody ----------------------------------------------------------------------------------------------
  /** SampConnect's names of the panels, all of which the admin must work on. */
  private remote(brand: BrandSelection, panels: PanelCode[]): string[] {
    const mine = [...this.connect.supportPanels(brand).values()];
    const other = panels.find((p) => !mine.includes(p));
    if (other) throw new ForbiddenException(`${other.toUpperCase()} is not a panel you are working on now`);
    return panels.map(connectPanelId);
  }

  private async broadcasts(rows: RemoteBroadcast[], brand: BrandSelection): Promise<ConnectBroadcast[]> {
    const names = await this.connect.adminNames(rows.map((b) => b.by));
    const mine = this.connect.supportPanels(brand);
    return rows.map((b) => ({
      ...b,
      panels: b.panels.map(this.code),
      by: names.get(idOf(b.by)) ?? 'Team',
      mine: b.panels.every((p) => mine.has(p)),
    }));
  }

  async audience(actor: string, brand: BrandSelection, panels: PanelCode[]): Promise<ConnectBroadcastReach> {
    const c = await this.connect.client();
    const r = await c.admin<{ total: number; panels: Record<string, number> }>(
      actor,
      'POST',
      'support-broadcasts/audience',
      { panels: this.remote(brand, panels) },
    );
    return {
      total: r.total,
      panels: Object.fromEntries(Object.entries(r.panels).map(([p, n]) => [this.code(p), n])),
    };
  }

  async addBroadcastFile(actor: string, name: string, bytes: Uint8Array): Promise<ConnectSupportFile> {
    const path = `support-broadcasts/files?name=${encodeURIComponent(name)}`;
    return (await this.connect.client()).admin(actor, 'POST', path, bytes);
  }

  async broadcast(
    actor: string,
    brand: BrandSelection,
    body: ConnectBroadcastSend,
  ): Promise<ConnectBroadcast> {
    const panels = this.remote(brand, body.panels);
    const c = await this.connect.client();
    const r = await c.admin<RemoteBroadcast>(actor, 'POST', 'support-broadcasts', { ...body, panels });
    return (await this.broadcasts([r], brand))[0]!;
  }

  async broadcastList(actor: string, brand: BrandSelection, page: number): Promise<ConnectBroadcastPage> {
    const panels = [...this.connect.supportPanels(brand).keys()].join(',');
    const c = await this.connect.client();
    const r = await c.admin<Omit<ConnectBroadcastPage, 'items'> & { items: RemoteBroadcast[] }>(
      actor,
      'GET',
      `support-broadcasts?${new URLSearchParams({ panels, page: String(page) })}`,
    );
    return { ...r, items: await this.broadcasts(r.items, brand) };
  }

  /** One message, when it went to a panel the admin works on. */
  async broadcastOne(actor: string, brand: BrandSelection, id: string): Promise<ConnectBroadcast> {
    const c = await this.connect.client();
    const r = await c.admin<RemoteBroadcast>(actor, 'GET', `support-broadcasts/${id}`);
    if (!r.panels.some((p) => this.connect.supportPanels(brand).has(p)))
      throw new ForbiddenException('This message went to another panel');
    return (await this.broadcasts([r], brand))[0]!;
  }

  async takeBack(actor: string, brand: BrandSelection, id: string): Promise<ConnectBroadcast> {
    const b = await this.broadcastOne(actor, brand, id);
    if (!b.mine)
      throw new ForbiddenException(
        'It also went to panels you are not working on now. Pick “All panels” at the top, or ask an admin of all of them.',
      );
    const c = await this.connect.client();
    const r = await c.admin<RemoteBroadcast>(actor, 'POST', `support-broadcasts/${id}/take-back`);
    return (await this.broadcasts([r], brand))[0]!;
  }

  async broadcastFile(actor: string, brand: BrandSelection, id: string) {
    await this.broadcastOne(actor, brand, id);
    return this.download(actor, `support-broadcasts/${id}/file`);
  }
}

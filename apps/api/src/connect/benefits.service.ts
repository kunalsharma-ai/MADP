import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AddBenefitCodesSchema,
  BenefitAdminOrders,
  BenefitAdminOrdersQuery,
  BenefitCodeRow,
  BenefitCodesAdded,
  BenefitDesk,
  BenefitEarning,
  BenefitLiability,
  BenefitOrderState,
  BenefitPartner,
  BenefitPicture,
  BenefitSettings,
  BenefitStats,
  BenefitStatsQuery,
} from '@madp/contracts';
import type { z } from 'zod';
import { PanelDirectory } from '../panels/panel-directory.js';
import { connectPanelId } from './connect-people.js';
import { Connect } from './connect.service.js';

const id = encodeURIComponent;
const search = (q: object) =>
  new URLSearchParams(
    Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
  ).toString();

/**
 * Rewards & Benefits. SampConnect keeps the points, the stock, the codes and the draws, because they are decided in the
 * moment a member taps (its docs/rewards-benefits.md); nothing of it can be set there. This passes on what MADP's admins
 * ask for, with their id for the log on the other side.
 */
@Injectable()
export class Benefits {
  constructor(
    private readonly connect: Connect,
    private readonly directory: PanelDirectory,
  ) {}

  private async call<T>(by: string, method: string, path = '', body?: unknown): Promise<T> {
    return (await this.connect.client()).admin<T>(by, method, `benefits${path}`, body);
  }

  desk = (by: string) => this.call<BenefitDesk>(by, 'GET');
  settings = (by: string, v: Partial<BenefitSettings>) => this.call<BenefitDesk>(by, 'PATCH', '/settings', v);
  earning = (by: string, v: BenefitEarning) => this.call<BenefitDesk>(by, 'PUT', '/earning', v);

  save = (by: string, kind: 'categories' | 'brands' | 'rewards' | 'games', key: string | null, v: object) =>
    this.call<BenefitDesk>(by, key ? 'PUT' : 'POST', `/${kind}${key ? `/${id(key)}` : ''}`, v);
  drop = (by: string, kind: 'categories' | 'brands', key: string) =>
    this.call<BenefitDesk>(by, 'DELETE', `/${kind}/${id(key)}`);
  order = (by: string, kind: 'categories' | 'rewards', ids: string[]) =>
    this.call<BenefitDesk>(by, 'PUT', `/${kind}/order`, { ids });
  step = (by: string, kind: 'rewards' | 'games', key: string, step: 'archive' | 'restore' | 'tell') =>
    this.call<BenefitDesk>(by, 'POST', `/${kind}/${id(key)}/${step}`);

  codes = (by: string, reward: string, page: number) =>
    this.call<{ items: BenefitCodeRow[]; total: number }>(
      by,
      'GET',
      `/rewards/${id(reward)}/codes?page=${page}`,
    );
  addCodes = (by: string, reward: string, v: z.output<typeof AddBenefitCodesSchema>) =>
    this.call<BenefitCodesAdded>(by, 'POST', `/rewards/${id(reward)}/codes`, v);
  dropCodes = (by: string, reward: string, q: object) =>
    this.call<{ removed: number }>(by, 'DELETE', `/rewards/${id(reward)}/codes?${search(q)}`);

  async orders(by: string, q: BenefitAdminOrdersQuery): Promise<BenefitAdminOrders> {
    const r = await this.call<BenefitAdminOrders>(by, 'GET', `/orders?${search(q)}`);
    // SampConnect's short name of a panel back to MADP's own.
    const code = new Map(this.directory.all().map((p) => [connectPanelId(p.code), p.code as string]));
    return {
      ...r,
      items: r.items.map((o) => ({
        ...o,
        accounts: (o.accounts ?? []).flatMap((a) =>
          code.has(a.panel) ? [{ ...a, panel: code.get(a.panel)! }] : [],
        ),
      })),
    };
  }
  decide = (by: string, order: string, v: object) =>
    this.call<{ state: BenefitOrderState }>(by, 'POST', `/orders/${id(order)}/decide`, v);

  conversions = (by: string, clicks: string[]) =>
    this.call<{ counted: number }>(by, 'POST', '/conversions', { clicks });
  async partner(by: string): Promise<BenefitPartner> {
    const { path } = await this.call<{ path: string }>(by, 'GET', '/partner');
    return { url: `${(await this.connect.client()).address}${path}` };
  }
  stats = (by: string, q: BenefitStatsQuery) => this.call<BenefitStats>(by, 'GET', `/stats?${search(q)}`);
  liability = (by: string, fresh: boolean) =>
    this.call<BenefitLiability>(by, 'GET', `/liability${fresh ? '?fresh=1' : ''}`);

  addPicture = (by: string, bytes: Uint8Array) => this.call<BenefitPicture>(by, 'POST', '/pictures', bytes);
  async picture(p: string) {
    const r = await (await this.connect.client()).benefitPicture(p);
    if (!r || !/^image\/(png|jpeg|webp)$/.test(r.type)) throw new NotFoundException('No such picture');
    return r;
  }
}

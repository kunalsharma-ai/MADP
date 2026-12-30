import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AddBenefitCodesSchema,
  BenefitAdminOrders,
  BenefitAdminOrdersQuery,
  BenefitAudience,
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
  CoinRules,
  CoinRulesView,
  CoinSimPair,
  RankSettingsView,
  SaveCoinRules,
  SaveRankSettings,
} from '@madp/contracts';
import type { z } from 'zod';
import { PanelDirectory } from '../panels/panel-directory.js';
import { connectPanelId } from './connect-people.js';
import { Connect, idOf } from './connect.service.js';

/** An audience as SampConnect keeps it: neutral codes in place of MADP's member types. */
type Sent = { groups: string[]; others: boolean; people: { panel: string; externalUserId: string }[] };
type For = { audience?: BenefitAudience };
type Sender = Omit<BenefitDesk, 'segments'>;

const id = encodeURIComponent;
const search = (q: object) =>
  new URLSearchParams(
    Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
  ).toString();

type BenefitThing = 'categories' | 'brands' | 'rewards' | 'games' | 'campaigns';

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

  // ─── who an offer is for ──────────────────────────────────────────────────

  /** SampConnect's short name of a panel back to MADP's own. */
  private panels = () => new Map(this.directory.all().map((p) => [connectPanelId(p.code), p.code as string]));

  /** What SampConnect answers, in MADP's words. */
  private async out(d: Sender): Promise<BenefitDesk> {
    const segments = await this.connect.offerSegments();
    const key = new Map(segments.map((s) => [s.code, s.key]));
    const panel = this.panels();
    const ours = <T extends { audience?: unknown }>(x: T): T => {
      const a = x.audience as Sent | undefined;
      return {
        ...x,
        audience: {
          // One that is gone stays visible: dropping it would open the offer to everybody.
          segments: (a?.groups ?? []).map((g) => key.get(g) ?? `gone:${g}`),
          others: a?.others ?? false,
          people: (a?.people ?? []).map((p) => ({ ...p, panel: panel.get(p.panel) ?? p.panel })),
        },
      };
    };
    return {
      ...d,
      rewards: d.rewards.map(ours),
      games: d.games.map(ours),
      segments: segments.map(({ key, label }) => ({ key, label })),
    };
  }
  /** The other way round. A member type about health, or one for teens, is refused, whoever asks. */
  private async sent(v: object): Promise<object> {
    const a = (v as For).audience;
    if (!a) return v;
    const codes = new Map((await this.connect.offerSegments()).map((s) => [s.key, s.code]));
    const known = new Set(this.directory.all().map((p) => p.code as string));
    const audience: Sent = {
      groups: a.segments.map((s) => {
        const code = codes.get(s);
        if (!code)
          throw new BadRequestException(
            'An offer can’t be made for this member type: it says something about health, is for teens, or is gone',
          );
        return code;
      }),
      others: a.others,
      people: a.people.map((p) => {
        if (!known.has(p.panel)) throw new BadRequestException(`There is no panel "${p.panel}"`);
        return { ...p, panel: connectPanelId(p.panel) };
      }),
    };
    return { ...v, audience };
  }
  private change = async (by: string, method: string, path: string, body?: unknown): Promise<BenefitDesk> =>
    this.out(await this.call<Sender>(by, method, path, body));

  desk = (by: string) => this.change(by, 'GET', '');
  settings = (by: string, v: Partial<BenefitSettings>) => this.change(by, 'PATCH', '/settings', v);
  earning = (by: string, v: BenefitEarning) => this.change(by, 'PUT', '/earning', v);

  rules = async (by: string) => this.named(await this.call<CoinRulesView>(by, 'GET', '/rules'));
  saveRules = async (by: string, v: SaveCoinRules) =>
    this.named(await this.call<CoinRulesView>(by, 'PUT', '/rules', v));
  simulate = (by: string, v: { rules: CoinRules; members: number }) =>
    this.call<CoinSimPair>(by, 'POST', '/rules/simulate', v);
  ranks = (by: string) => this.call<RankSettingsView>(by, 'GET', '/ranks');
  saveRanks = (by: string, v: SaveRankSettings) => this.call<RankSettingsView>(by, 'PUT', '/ranks', v);
  /** Who changed the rules, by name. Somebody of SampConnect's own console has none here. */
  private async named(v: CoinRulesView): Promise<CoinRulesView> {
    const names = await this.connect.adminNames(v.history.map((h) => h.by));
    return {
      ...v,
      history: v.history.map((h) => ({ ...h, by: (h.by && names.get(idOf(h.by))) || 'SampConnect console' })),
    };
  }

  save = async (by: string, kind: BenefitThing, key: string | null, v: object) =>
    this.change(by, key ? 'PUT' : 'POST', `/${kind}${key ? `/${id(key)}` : ''}`, await this.sent(v));
  drop = (by: string, kind: 'categories' | 'brands' | 'campaigns', key: string) =>
    this.change(by, 'DELETE', `/${kind}/${id(key)}`);
  order = (by: string, kind: 'categories' | 'rewards', ids: string[]) =>
    this.change(by, 'PUT', `/${kind}/order`, { ids });
  step = (by: string, kind: 'rewards' | 'games', key: string, step: 'archive' | 'restore' | 'tell') =>
    this.change(by, 'POST', `/${kind}/${id(key)}/${step}`);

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
    const code = this.panels();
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

  answer = (by: string, order: string, v: object) =>
    this.call<{ ok: true }>(by, 'POST', `/orders/${id(order)}/help`, v);
  confirm = (by: string, refs: string[]) => this.call<{ counted: number }>(by, 'POST', '/confirm', { refs });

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

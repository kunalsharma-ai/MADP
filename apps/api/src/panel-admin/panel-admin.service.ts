import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  NotFoundException,
  NotImplementedException,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  BadRequestException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { BankOverview, PanelCode } from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R, PanelAdminClient, PanelAdminError } from '@madp/connectors';
import { CAPABILITIES, matchOperation } from '@madp/panel-contract';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { Database } from '../db/database.js';
import { brandSettings } from '../db/schema.js';
import { bankOverview } from './bank-overview.js';

const EXPORT_PATH = R.qbExport;
/** How long a question bank summary counts as current. Older ones are still served while a new one is read. */
const SUMMARY_FRESH_MS = 3 * 60 * 1000;
const EXPORT_TIMEOUT_MS = 100_000;
const READ_FRESH_MS = 15_000;
const READ_STALE_MS = 10 * 60 * 1000;
const READ_MAX_KEPT = 300;
/** One profile questionnaire with its pages, as the panel's bank export has it. */
export interface BankProfile {
  slug: string;
  category: string;
  name: string;
  isActive: boolean;
  pages: { title: string; questions: string[] }[];
}
/** What MADP keeps of the whole bank: the overview and the profile pages, never the ~300k options themselves. */
export interface BankSummary {
  at: number;
  overview: BankOverview;
  profiles: BankProfile[];
}
interface SummaryEntry {
  ok?: BankSummary;
  pending?: Promise<BankSummary>;
  /** Bumped by every write through MADP; a read that started before the last write is out of date when it lands. */
  gen: number;
  okGen?: number;
}
const low = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim().toLowerCase();

export function bankProfiles(rows: Record<string, unknown>[] | undefined): BankProfile[] {
  return (rows ?? []).map((p) => ({
    slug: low(p.slug),
    category: low(p.category),
    name: String(p.name ?? ''),
    isActive: p.isActive !== false,
    pages: (Array.isArray(p.pages) ? p.pages : [])
      .filter((pg): pg is unknown[] => Array.isArray(pg) && pg.length >= 1)
      .map((pg) => ({ title: String(pg[0] ?? ''), questions: pg.slice(1).map(low).filter(Boolean) })),
  }));
}

interface ReadEntry {
  panel: PanelCode;
  ok?: { at: number; data: unknown };
  pending?: Promise<{ data: unknown; staleSince?: string }>;
}

/**
 * Calls the shared panel backend's signed admin API for one brand. The brand's hostname is the first origin in its
 * brand settings, so the panel filters every query on that brand. Panel errors become the matching HTTP errors.
 */
@Injectable()
export class PanelAdminService {
  constructor(
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  /** Whether the brand's admin API is configured (an address with the sync token or an admin secret), on Panel connections or in env. */
  configured(panel: PanelCode): boolean {
    return this.registry.adminConfig(panel) !== null;
  }

  /** Brands whose panel refused the token while the signed secret worked; later calls go straight to the secret. */
  private readonly secretFirst = new Set<PanelCode>();

  /**
   * The clients to try, in order: the token one first (T2O, MFR and MHO all take the panel token; T2O and MHO take
   * nothing else), then the signed one when a secret is saved. A stale secret, saved on Panel connections or set in
   * the server's PANEL_ADMIN_API_SECRET, then can't block the screens while the token works (Kunal, 3 Dec 2026).
   */
  private async clients(panel: PanelCode, timeoutMs?: number): Promise<PanelAdminClient[]> {
    const cfg = this.registry.adminConfig(panel);
    if (!cfg)
      throw new ServiceUnavailableException({
        code: 'panel_admin_not_configured',
        message: `The ${panel.toUpperCase()} panel admin API is not connected yet. Set the panel's address and token on Panel connections.`,
      });
    const { baseUrl, secret, token } = cfg;
    const row = await this.database.db.query.brandSettings.findFirst({
      where: eq(brandSettings.panel, panel),
    });
    const origin = row?.origins[0];
    if (!origin) throw new ServiceUnavailableException(`No hostname set for ${panel} in Brands & settings`);
    const list: PanelAdminClient[] = [];
    const t = timeoutMs ? { timeoutMs } : {};
    if (token) list.push(new PanelAdminClient(panel, { baseUrl, origin, token, ...t }));
    if (secret) list.push(new PanelAdminClient(panel, { baseUrl, origin, secret, ...t }));
    if (list.length === 2 && this.secretFirst.has(panel)) list.reverse();
    return list;
  }

  /** A refusal of the credential (401/403) or an admin API that is off for signed calls (404 on the old backend). */
  private static credentialRefused(e: unknown): boolean {
    return e instanceof PanelAdminError && [401, 403, 404].includes(e.httpStatus);
  }

  async call<T>(
    panel: PanelCode,
    actor: string,
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
    body?: unknown,
    opts: { timeoutMs?: number } = {},
  ): Promise<T> {
    this.requireCapability(panel, method, path);
    // Any write can change the bank, so the cached export of that panel is read fresh next time.
    if (method !== 'GET') {
      this.exports.delete(panel);
      this.dropReads(panel);
      const sum = this.summaries.get(panel);
      if (sum) sum.gen++;
    }
    const [first, second] = await this.clients(panel, opts.timeoutMs);
    try {
      try {
        return await first!.call<T>(actor, method, path, query, body);
      } catch (e) {
        if (!second || !PanelAdminService.credentialRefused(e)) throw e;
        let result: T;
        try {
          result = await second.call<T>(actor, method, path, query, body);
        } catch (e2) {
          // The other credential was refused too: the first answer says more. A token the panel took but answered
          // 404 ("no such route" on a panel that lacks a screen) must not turn into "refused MADP's credential"
          // because the old secret then got a 401; the screen falls back to MADP's copy on that 404.
          if (
            e2 instanceof PanelAdminError &&
            (e2.httpStatus === 401 || e2.httpStatus === 403) &&
            e instanceof PanelAdminError &&
            e.httpStatus === 404
          )
            throw e;
          throw e2;
        }
        // The second credential worked, so it goes first next time.
        if (this.secretFirst.has(panel)) this.secretFirst.delete(panel);
        else this.secretFirst.add(panel);
        return result;
      }
    } catch (e) {
      if (!(e instanceof PanelAdminError)) throw e;
      const payload = { code: e.code, message: e.message };
      if (e.httpStatus === 404) throw new NotFoundException(payload);
      if (e.httpStatus === 409) throw new ConflictException(payload);
      if (e.httpStatus === 422) throw new UnprocessableEntityException(payload);
      if (e.httpStatus === 400) throw new BadRequestException(payload);
      // A route the panel serves but can't do yet (T2O/MHO before an update): say so plainly, nothing was changed.
      if (e.httpStatus === 501)
        throw new NotImplementedException({
          code: e.code,
          message: `${panel.toUpperCase()}: ${e.message}. Its panel needs an update first; nothing was changed.`,
        });
      // 401/403 from the panel mean MADP's own credential is wrong: an operator problem, not the admin's.
      if (e.httpStatus === 401 || e.httpStatus === 403)
        throw new BadGatewayException({
          code: 'panel_admin_auth',
          message:
            "The panel refused MADP's credential. On Panel connections, save the panel's current app token and clear the Admin secret (T2O and MHO take the token only), then press Test connection.",
        });
      if (e.code === 'panel_timeout') throw new GatewayTimeoutException(payload);
      if (e.httpStatus >= 500 || e.code === 'unreachable') throw new BadGatewayException(payload);
      throw new HttpException(payload, e.httpStatus);
    }
  }

  /**
   * Every call goes through the MADP Panel API Contract: the route must be a contract route, and the panel must offer
   * its capability. A panel that did not declare it answers 501 `capability_not_supported`, before anything is sent.
   */
  requireCapability(panel: PanelCode, method: string, path: string) {
    const m = matchOperation(method, path);
    if (!m)
      throw new InternalServerErrorException({
        code: 'route_not_in_contract',
        message: `${method} ${path.split('?')[0]} is not a route of the panel API contract`,
      });
    const contract = this.registry.contract(panel);
    if (!contract.capabilities.includes(m.op.capability))
      throw new NotImplementedException({
        code: 'capability_not_supported',
        capability: m.op.capability,
        // Said in plain words: the admin pressed a button, and the panel is simply not updated for it yet.
        message: `${panel.toUpperCase()} can't do "${CAPABILITIES[m.op.capability].title}" yet. Its panel needs an update first; nothing was changed. Once the panel is updated, press Check contract on Panel connections and try again.`,
      });
    return m.op;
  }

  /**
   * The whole question bank export (GET qb/export). A real bank carries about 300k options (two city lists are 129k
   * each), so one read can take longer than the usual 20 s: it gets 100 s, and callers waiting at the same time share
   * one read. The parsed export is several hundred MB in memory, so it is not kept once it has been handed out: the
   * screens use the small summary below instead, and only the Download button and the import ask for the whole file.
   */
  async bankExport<T>(panel: PanelCode, actor: string, opts: { fresh?: boolean } = {}): Promise<T> {
    const hit = this.exports.get(panel);
    if (hit && !opts.fresh) return hit.data as Promise<T>;
    const data = this.call<T>(panel, actor, 'GET', EXPORT_PATH, undefined, undefined, {
      timeoutMs: EXPORT_TIMEOUT_MS,
    });
    const entry = { data: data as Promise<unknown> };
    this.exports.set(panel, entry);
    const done = () => {
      if (this.exports.get(panel) === entry) this.exports.delete(panel);
    };
    data.then(done, done);
    return data;
  }

  /**
   * The question bank overview and profile pages, built from one export read. Screens get the last copy at once,
   * even when it is a few minutes old or a change was just made (`refreshing` then says a newer one is on its way),
   * so the Question bank screen never waits on the panel after its first load. `current` waits for the newer copy
   * instead, for a step that must not start from an old profile.
   */
  async bankSummary(
    panel: PanelCode,
    actor: string,
    opts: { current?: boolean } = {},
  ): Promise<BankSummary & { refreshing: boolean }> {
    let e = this.summaries.get(panel);
    if (!e) this.summaries.set(panel, (e = { gen: 0 }));
    const entry = e;
    const outdated = !entry.ok || entry.okGen !== entry.gen || Date.now() - entry.ok.at > SUMMARY_FRESH_MS;
    if (outdated && !entry.pending) {
      const gen = entry.gen;
      const p = this.bankExport<{ Profile?: Record<string, unknown>[]; Question?: Record<string, unknown>[]; Option?: Record<string, unknown>[] }>(
        panel,
        actor,
      ).then((bank) => ({ at: Date.now(), overview: bankOverview(bank), profiles: bankProfiles(bank.Profile) }));
      entry.pending = p;
      p.then(
        (s) => {
          entry.ok = s;
          entry.okGen = gen;
        },
        () => undefined,
      ).finally(() => {
        if (entry.pending === p) entry.pending = undefined;
      });
    }
    if (entry.ok && !(opts.current && outdated)) return { ...entry.ok, refreshing: !!entry.pending };
    return { ...(await entry.pending!), refreshing: false };
  }
  private readonly summaries = new Map<PanelCode, SummaryEntry>();

  private readonly exports = new Map<PanelCode, { data: Promise<unknown> }>();

  /**
   * A GET that several parts of one screen ask for at once (the member page reads the member for its own card and
   * again for the ledger's teen check) goes to the panel once: callers within `freshMs` share the answer. When the
   * panel then times out or can't be reached, the last good answer (up to `staleMs` old) is served instead, with
   * `staleSince`, so the screen shows it with a "panel is slow" note rather than failing. Any write to that panel
   * through MADP drops the kept answers, so a change is seen on the next load.
   */
  async cachedRead<T>(
    panel: PanelCode,
    actor: string,
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
    opts: { freshMs?: number; staleMs?: number } = {},
  ): Promise<{ data: T; staleSince?: string }> {
    const freshMs = opts.freshMs ?? READ_FRESH_MS;
    const staleMs = opts.staleMs ?? READ_STALE_MS;
    const key = `${panel} ${path}?${new URLSearchParams(
      Object.entries(query ?? {})
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)] as [string, string])
        .sort(),
    )}`;
    const hit = this.reads.get(key);
    if (hit?.pending) return (await hit.pending) as { data: T; staleSince?: string };
    if (hit?.ok && Date.now() - hit.ok.at < freshMs) return { data: hit.ok.data as T };
    const entry: ReadEntry = { panel, ok: hit?.ok };
    entry.pending = this.call<T>(panel, actor, 'GET', path, query).then(
      (data) => {
        entry.ok = { at: Date.now(), data };
        return { data };
      },
      (e: unknown) => {
        const slow = e instanceof GatewayTimeoutException || e instanceof BadGatewayException;
        if (slow && entry.ok && Date.now() - entry.ok.at < staleMs)
          return { data: entry.ok.data, staleSince: new Date(entry.ok.at).toISOString() };
        if (!entry.ok && this.reads.get(key) === entry) this.reads.delete(key);
        throw e;
      },
    );
    this.reads.set(key, entry);
    try {
      return (await entry.pending) as { data: T; staleSince?: string };
    } finally {
      entry.pending = undefined;
      this.trimReads();
    }
  }
  private readonly reads = new Map<string, ReadEntry>();
  private dropReads(panel: PanelCode) {
    for (const [k, v] of this.reads) if (v.panel === panel) this.reads.delete(k);
  }
  private trimReads() {
    // a small, short-lived copy: never more than a few hundred answers in memory
    while (this.reads.size > READ_MAX_KEPT) this.reads.delete(this.reads.keys().next().value!);
  }

  /** Whether the panel offers a capability (for screens that hide what a panel can't do). */
  offers(panel: PanelCode, capability: keyof typeof CAPABILITIES): boolean {
    return this.registry.contract(panel).capabilities.includes(capability);
  }

  static forbidden(): never {
    throw new ForbiddenException('Not permitted on this brand');
  }

  static reasonRequired(): never {
    throw new BadRequestException({ code: 'reason_required', message: 'A reason is required' });
  }
}

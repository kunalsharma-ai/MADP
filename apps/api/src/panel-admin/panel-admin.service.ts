import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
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
import type { PanelCode } from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R, PanelAdminClient, PanelAdminError } from '@madp/connectors';
import { CAPABILITIES, matchOperation } from '@madp/panel-contract';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { Database } from '../db/database.js';
import { brandSettings } from '../db/schema.js';

const EXPORT_PATH = R.qbExport;
const EXPORT_TTL_MS = 3 * 60 * 1000;
const EXPORT_TIMEOUT_MS = 100_000;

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
    if (method !== 'GET') this.exports.delete(panel);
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
      // 401/403 from the panel mean MADP's own credential is wrong: an operator problem, not the admin's.
      if (e.httpStatus === 401 || e.httpStatus === 403)
        throw new BadGatewayException({
          code: 'panel_admin_auth',
          message:
            "The panel refused MADP's credential. On Panel connections, save the panel's current app token and clear the Admin secret (T2O and MHO take the token only), then press Test connection.",
        });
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
   * The whole question bank export (GET qb/export), shared by every screen that needs it. A real bank carries about
   * 300k options, so one read can take longer than the usual 30 s: it gets 100 s (the gateway allows 120 s), callers
   * waiting at the same time share one read, and the result is kept for a few minutes. Any write to the panel clears it.
   */
  async bankExport<T>(panel: PanelCode, actor: string, opts: { fresh?: boolean } = {}): Promise<T> {
    const hit = this.exports.get(panel);
    // `fresh` (apply's drift check) never takes a kept copy: a change made on the panel itself must be seen.
    if (hit && !opts.fresh && (hit.pending || Date.now() - hit.at < EXPORT_TTL_MS)) return hit.data as Promise<T>;
    const data = this.call<T>(panel, actor, 'GET', EXPORT_PATH, undefined, undefined, { timeoutMs: EXPORT_TIMEOUT_MS });
    const entry = { at: Date.now(), pending: true, data: data as Promise<unknown> };
    this.exports.set(panel, entry);
    data.then(
      () => {
        entry.pending = false;
        entry.at = Date.now();
      },
      () => {
        if (this.exports.get(panel) === entry) this.exports.delete(panel);
      },
    );
    return data;
  }
  private readonly exports = new Map<PanelCode, { at: number; pending: boolean; data: Promise<unknown> }>();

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

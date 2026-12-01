import {
  BadRequestException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { PanelCode, PanelTokenPolicy } from '@madp/contracts';
import type { Request } from 'express';
import { PanelAdminClient, PanelAdminError } from '@madp/connectors';
import { pathOf } from '@madp/panel-contract';
import { AuditService } from '../audit/audit.service.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { brandSettings, panelConnections } from '../db/schema.js';
import { ConnectorRegistry } from './connector-registry.js';
import { tokenExpiry } from './token-expiry.js';

const DAY = 86_400_000;
/** How often MADP checks whether a token is due for renewal. */
const CHECK_EVERY_MS = 60 * 60_000;
/** After a failed automatic renew, wait this long before trying again (and keep the owner's alert up meanwhile). */
const RETRY_AFTER_MS = 6 * 60 * 60_000;
/** The old token keeps working this long after a renew, so MADP saves the new one first. */
const GRACE_MINUTES = 10;

export interface RenewResult {
  ok: boolean;
  message: string;
  expiresAt: string | null;
}

interface RenewAnswer {
  token?: unknown;
  expiresAt?: unknown;
  previous?: { endsAt?: unknown };
}

const hint = (s: string) => `…${s.slice(-4)}`;

/** When auto-renew runs next: `autoRenewDaysBefore` days before the token's end. Null when it never runs. */
export function nextRenewAt(policy: PanelTokenPolicy | null, expiresAt: string | null): string | null {
  if (!policy?.autoRenewDaysBefore || !expiresAt) return null;
  return new Date(new Date(expiresAt).getTime() - policy.autoRenewDaysBefore * DAY).toISOString();
}

/**
 * Renews the panel token MADP calls with (Panel API Contract 1.5.0, `admin.token`), by hand from Panel connections or
 * on its own before the token runs out, with the lifetime the owner picked there (days or never).
 *
 * MADP asks the panel for a new token with the current one, saves it encrypted, and the panel ends the old one a few
 * minutes later. The token never appears in the audit trail or a log: only its end date and the last four characters.
 * One renew per panel at a time across API instances (a Postgres advisory lock).
 */
@Injectable()
export class TokenRenewer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(TokenRenewer.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.tick().catch(() => undefined), CHECK_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Panels whose token is due: auto-renew on, a token with an end date, and that date within the window. */
  async due(now = Date.now()): Promise<PanelCode[]> {
    const rows = await this.database.db.select().from(panelConnections);
    const out: PanelCode[] = [];
    for (const row of rows) {
      const policy = (row.tokenPolicy as PanelTokenPolicy | null) ?? null;
      if (!policy?.autoRenewDaysBefore) continue;
      const cur = this.registry.connection(row.panel);
      if (!cur.syncBaseUrl || !cur.syncToken) continue;
      const exp = tokenExpiry(cur.syncToken);
      if (exp?.kind !== 'date') continue;
      const at = nextRenewAt(policy, exp.at);
      if (!at || new Date(at).getTime() > now) continue;
      if (row.tokenRenewAuto && row.tokenRenewOk === false && row.tokenRenewedAt)
        if (now - row.tokenRenewedAt.getTime() < RETRY_AFTER_MS) continue;
      out.push(row.panel);
    }
    return out;
  }

  /** One round of automatic renewals. Exposed for tests. */
  async tick(now = Date.now()) {
    try {
      await this.registry.reload();
    } catch (e) {
      this.log.warn(`Panel connections not reloaded: ${(e as Error).message}`);
    }
    for (const panel of await this.due(now)) {
      const r = await this.renew(panel, {
        actor: null,
        auto: true,
        reason: 'Automatic renew before the token ends',
      });
      if (r.ok) this.log.log(`${panel}: token renewed automatically, ${r.message}`);
      else this.log.warn(`${panel}: automatic token renew failed: ${r.message}`);
    }
  }

  /**
   * Renews one panel's token with the saved lifetime. Never throws for a panel-side failure: the result and the saved
   * status say what happened. Throws 400 when there is nothing to renew with.
   */
  async renew(
    panel: PanelCode,
    opts: {
      actor: string | null;
      auto: boolean;
      reason: string;
      request?: Request;
    },
  ): Promise<RenewResult> {
    const row = await this.database.db.query.panelConnections.findFirst({
      where: eq(panelConnections.panel, panel),
    });
    const policy = (row?.tokenPolicy as PanelTokenPolicy | null) ?? null;
    if (!policy) throw new BadRequestException('Pick how long the token lasts first, then renew it');
    const cur = this.registry.connection(panel);
    if (!cur.syncBaseUrl || !cur.syncToken)
      throw new BadRequestException('Save the panel address and its token first');
    if (!this.registry.contract(panel).capabilities.includes('admin.token'))
      return this.finish(panel, opts, policy, {
        ok: false,
        message: 'This panel does not offer token renew. It needs the panel update with contract 1.5.0.',
        expiresAt: null,
      });
    const origin = await this.origin(panel);
    if (!origin)
      throw new BadRequestException('Add the brand address on Brands & settings first (the panel checks it)');

    const client = await this.database.pool.connect();
    const key = `madp.token.${panel}`;
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock(hashtext($1)) as ok', [
        key,
      ]);
      if (!got.rows[0]?.ok)
        return { ok: false, message: 'A renew of this panel is already running', expiresAt: null };
      try {
        return await this.renewLocked(panel, opts, policy, cur.syncBaseUrl, cur.syncToken, origin);
      } finally {
        await client.query('select pg_advisory_unlock(hashtext($1))', [key]);
      }
    } finally {
      client.release();
    }
  }

  private async renewLocked(
    panel: PanelCode,
    opts: Parameters<TokenRenewer['renew']>[1],
    policy: PanelTokenPolicy,
    baseUrl: string,
    token: string,
    origin: string,
  ): Promise<RenewResult> {
    const before = tokenExpiry(token);
    const api = new PanelAdminClient(panel, { baseUrl, origin, token, timeoutMs: 20_000 });
    let answer: RenewAnswer;
    try {
      answer = await api.call<RenewAnswer>(
        opts.actor ?? 'system',
        'POST',
        pathOf('admin', 'tokenRenew'),
        undefined,
        {
          lifetimeDays: policy.lifetimeDays,
          label: 'MADP',
          previousEndsInMinutes: GRACE_MINUTES,
        },
      );
    } catch (e) {
      const status = e instanceof PanelAdminError ? e.httpStatus : 0;
      const message =
        status === 404 || status === 501
          ? 'This panel does not offer token renew yet. It needs the panel update with contract 1.5.0.'
          : status === 401
            ? 'The panel no longer accepts the saved token. Paste a new token from the panel.'
            : (e as Error).message.slice(0, 300);
      return this.finish(panel, opts, policy, { ok: false, message, expiresAt: null });
    }
    const fresh = typeof answer?.token === 'string' ? answer.token.trim() : '';
    if (fresh.length < 16 || fresh.length > 4096)
      return this.finish(panel, opts, policy, {
        ok: false,
        message: 'The panel answered without a usable token',
        expiresAt: null,
      });
    const after = tokenExpiry(fresh);
    await this.database.db
      .update(panelConnections)
      .set({ syncTokenEnc: this.crypto.encrypt(fresh), syncTokenHint: hint(fresh), updatedAt: new Date() })
      .where(eq(panelConnections.panel, panel));
    await this.registry.reload();
    const expiresAt = after?.kind === 'date' ? after.at : null;
    const message = expiresAt
      ? `New token saved, valid until ${expiresAt.slice(0, 10)}`
      : 'New token saved, it never expires';
    return this.finish(
      panel,
      opts,
      policy,
      { ok: true, message, expiresAt },
      {
        before: { expiry: before },
        after: { expiry: after, hint: hint(fresh) },
        oldEndsAt: typeof answer.previous?.endsAt === 'string' ? answer.previous.endsAt : null,
      },
    );
  }

  /** Saves the outcome on the connection and writes the audit entry (never the token). */
  private async finish(
    panel: PanelCode,
    opts: Parameters<TokenRenewer['renew']>[1],
    policy: PanelTokenPolicy,
    result: RenewResult,
    detail?: { before: unknown; after: unknown; oldEndsAt: string | null },
  ): Promise<RenewResult> {
    await this.database.db
      .update(panelConnections)
      .set({
        tokenRenewedAt: new Date(),
        tokenRenewOk: result.ok,
        tokenRenewMessage: result.message,
        tokenRenewAuto: opts.auto,
      })
      .where(eq(panelConnections.panel, panel));
    await this.audit.record({
      ...(opts.request
        ? AuditService.fromRequest(opts.request)
        : { actorId: null, actorType: 'system' as const }),
      action: result.ok ? 'connections.token.renewed' : 'connections.token.renew_failed',
      ...(result.ok ? {} : { outcome: 'failure' as const }),
      panel,
      targetType: 'panel_connection',
      targetId: panel,
      reason: opts.reason,
      ...(detail ? { before: detail.before, after: detail.after } : {}),
      metadata: {
        auto: opts.auto,
        lifetimeDays: policy.lifetimeDays,
        message: result.message,
        ...(detail?.oldEndsAt ? { oldEndsAt: detail.oldEndsAt } : {}),
      },
    });
    return result;
  }

  private async origin(panel: PanelCode): Promise<string | null> {
    const row = await this.database.db.query.brandSettings.findFirst({
      where: eq(brandSettings.panel, panel),
    });
    return row?.origins[0] ?? null;
  }
}

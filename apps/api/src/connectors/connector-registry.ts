import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { ApiEnv } from '@madp/config';
import { isBuiltInPanel, type BuiltInPanelCode, type DataMode, type PanelCode } from '@madp/contracts';
import { DemoConnector, PanelApiConnector, type PanelConnector } from '@madp/connectors';
import { SHARED_BACKEND_CAPABILITIES, isCapability, type Capability } from '@madp/panel-contract';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import { panelConnections } from '../db/schema.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { InboxConnector } from '../networks/inbox-connector.js';
import { InboxService } from '../networks/inbox.service.js';

/**
 * What a panel offers under the MADP Panel API Contract. `discovered`: its own answer to GET /api/v1/contract, saved
 * by "Check contract". `assumed`: no passing check yet, so MADP assumes the shared panel backend that T2O, MFR and MHO
 * run today.
 */
export interface PanelContractState {
  source: 'discovered' | 'assumed';
  version: string | null;
  capabilities: Capability[];
}

export interface ConnectorSlot {
  panel: PanelCode;
  connector: PanelConnector;
  dataMode: DataMode;
  /** Why the connector is in this mode. Shown on the connector health screen. */
  reason: string;
}

/** Where a value comes from: the Panel connections screen, the environment, or nowhere yet. */
export type ConfigSource = 'console' | 'env' | 'none';

/** The settings a panel runs with after console values and environment fallbacks are combined. */
export interface EffectiveConnection {
  panel: PanelCode;
  syncBaseUrl?: string | undefined;
  syncToken?: string | undefined;
  adminBaseUrl?: string | undefined;
  adminSecret?: string | undefined;
  /** 0 means the automatic schedule is off for this panel. */
  syncIntervalMinutes: number;
  liveApproved: boolean;
  source: {
    syncBaseUrl: ConfigSource;
    syncToken: ConfigSource;
    adminBaseUrl: ConfigSource;
    adminSecret: ConfigSource;
    syncIntervalMinutes: ConfigSource;
    liveApproved: ConfigSource;
  };
}

type Row = typeof panelConnections.$inferSelect;

const ENV_KEYS = {
  t2o: { url: 'T2O_API_BASE_URL', token: 'T2O_API_TOKEN', admin: 'T2O_ADMIN_API_BASE_URL' },
  mfr: { url: 'MFR_API_BASE_URL', token: 'MFR_API_TOKEN', admin: 'MFR_ADMIN_API_BASE_URL' },
  mho: { url: 'MHO_API_BASE_URL', token: 'MHO_API_TOKEN', admin: 'MHO_ADMIN_API_BASE_URL' },
} as const satisfies Record<
  BuiltInPanelCode,
  { url: keyof ApiEnv; token: keyof ApiEnv; admin: keyof ApiEnv }
>;

function pick<T>(console: T | null | undefined, env: T | undefined): [T | undefined, ConfigSource] {
  if (console !== null && console !== undefined && console !== '') return [console, 'console'];
  if (env !== undefined && env !== '') return [env, 'env'];
  return [undefined, 'none'];
}

/**
 * Builds one connector per panel. A panel runs LIVE only when (a) live access to its production personal data has
 * been approved, on the Panel connections screen or through LIVE_SOURCE_APPROVED_PANELS, and (b) its base URL and
 * integration token are set. Otherwise it runs on DEMO fixtures. Values saved on the Panel connections screen win
 * over environment values; `reload()` applies a saved change without a restart.
 */
@Injectable()
export class ConnectorRegistry implements OnModuleInit {
  private readonly log = new Logger(ConnectorRegistry.name);
  private readonly slots = new Map<PanelCode, ConnectorSlot>();
  private readonly effective = new Map<PanelCode, EffectiveConnection>();
  private readonly contracts = new Map<PanelCode, PanelContractState>();

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly panels: PanelDirectory,
    private readonly inbox: InboxService,
  ) {
    this.apply(new Map(), false);
  }

  async onModuleInit() {
    await this.reload();
  }

  /** Re-reads the Panel connections rows and rebuilds every connector whose settings changed. */
  async reload() {
    await this.panels.reload();
    let rows: Row[] = [];
    try {
      rows = await this.database.db.select().from(panelConnections);
    } catch (e) {
      // Before the first migration the table doesn't exist yet: run on the environment alone.
      this.log.warn(`Panel connections not read (${(e as Error).message}); using environment values`);
    }
    this.apply(new Map(rows.map((r) => [r.panel, r])), true);
  }

  /** The combined settings for a panel. Holds secrets: never return it from a route. */
  connection(panel: PanelCode): EffectiveConnection {
    return this.effective.get(panel) ?? this.combine(panel, undefined);
  }

  /** The panel's contract capabilities: discovered when a check passed, otherwise the shared backend's. */
  contract(panel: PanelCode): PanelContractState {
    return (
      this.contracts.get(panel) ?? {
        source: 'assumed',
        version: null,
        capabilities: [...SHARED_BACKEND_CAPABILITIES],
      }
    );
  }

  /**
   * Admin API settings for a brand, or null while nothing is set. With an admin secret every call is signed; without
   * one MADP uses the sync token (the panel's admin token) and, when no admin address is set, the sync address. When
   * both are set the token comes along too, so a stale or wrong secret falls back to the token (Kunal, 2026-11-30).
   */
  adminConfig(panel: PanelCode): { baseUrl: string; secret?: string; token?: string } | null {
    const c = this.connection(panel);
    if (c.adminBaseUrl && c.adminSecret)
      return {
        baseUrl: c.adminBaseUrl,
        secret: c.adminSecret,
        ...(c.syncToken ? { token: c.syncToken } : {}),
      };
    const baseUrl = c.adminBaseUrl ?? c.syncBaseUrl;
    return baseUrl && c.syncToken ? { baseUrl, token: c.syncToken } : null;
  }

  /** Combines a console row with the environment. Exposed for the connection test. */
  combine(
    panel: PanelCode,
    row: Partial<Row> | undefined,
    decrypted?: { syncToken?: string; adminSecret?: string },
  ) {
    // Environment fallbacks exist only for the built-in panels; a panel added in the console is set there.
    const k = isBuiltInPanel(panel) ? ENV_KEYS[panel] : null;
    const env = this.env as unknown as Record<string, string | undefined>;
    const [syncBaseUrl, s1] = pick(row?.syncBaseUrl, k ? env[k.url] : undefined);
    const [syncToken, s2] = pick(
      decrypted?.syncToken ?? (row?.syncTokenEnc ? this.crypto.decrypt(row.syncTokenEnc) : null),
      k ? env[k.token] : undefined,
    );
    const [adminBaseUrl, s3] = pick(row?.adminBaseUrl, k ? env[k.admin] : undefined);
    const [adminSecret, s4] = pick(
      decrypted?.adminSecret ?? (row?.adminSecretEnc ? this.crypto.decrypt(row.adminSecretEnc) : null),
      // The shared panel backend has one admin API secret, so it applies to every brand on it.
      this.env.PANEL_ADMIN_API_SECRET,
    );
    const [interval, s5] = pick(row?.syncIntervalMinutes, this.env.SYNC_INTERVAL_MINUTES || undefined);
    const envLive = (this.env.LIVE_SOURCE_APPROVED_PANELS as readonly string[]).includes(panel);
    const liveApproved = Boolean(row?.liveApproved) || envLive;
    const eff: EffectiveConnection = {
      panel,
      syncBaseUrl,
      syncToken,
      adminBaseUrl,
      adminSecret,
      syncIntervalMinutes: interval ?? 0,
      liveApproved,
      source: {
        syncBaseUrl: s1,
        syncToken: s2,
        adminBaseUrl: s3,
        adminSecret: s4,
        syncIntervalMinutes: s5,
        liveApproved: row?.liveApproved ? 'console' : envLive ? 'env' : 'none',
      },
    };
    return eff;
  }

  /** A live connector for given settings, without registering it (used to test before saving). */
  liveConnector(panel: PanelCode, url: string, token: string): PanelApiConnector {
    const c = this.contracts.get(panel);
    return new PanelApiConnector(panel, {
      baseUrl: url,
      tenantHost: new URL(url).host,
      bearerToken: token,
      timeoutMs: this.env.PANEL_REQUEST_TIMEOUT_SECONDS * 1000,
      ...(c?.source === 'discovered' ? { declaredCapabilities: c.capabilities } : {}),
    });
  }

  private apply(rows: Map<PanelCode, Row>, logChanges: boolean) {
    for (const panel of this.panels.allCodes()) {
      const archived = !this.panels.isActive(panel);
      const row = rows.get(panel);
      const eff = this.combine(panel, row);
      if (archived) eff.liveApproved = false;
      const prevContract = this.contracts.get(panel);
      if (row?.contractOk && row.contractCapabilities?.length)
        this.contracts.set(panel, {
          source: 'discovered',
          version: row.contractVersion ?? null,
          capabilities: row.contractCapabilities.filter(isCapability),
        });
      else this.contracts.delete(panel);
      const contractChanged =
        JSON.stringify(prevContract ?? null) !== JSON.stringify(this.contracts.get(panel) ?? null);
      const prev = this.effective.get(panel);
      this.effective.set(panel, eff);
      // A network on other software has no API to call: it sends data to its inbox (upload or push).
      const inbox = this.panels.isInbox(panel);
      const live = Boolean(eff.liveApproved && (inbox || (eff.syncBaseUrl && eff.syncToken)));
      const reason = live
        ? inbox
          ? 'Live: reads the uploads and pushes this network sent'
          : 'Live read-only access approved and configured'
        : archived
          ? 'Panel archived: not synced'
          : !eff.liveApproved
            ? 'Live access to production personal data not yet approved'
            : 'Approved, but base URL or integration credential is not configured';
      const old = this.slots.get(panel);
      const unchanged =
        old &&
        prev &&
        old.reason === reason &&
        !contractChanged &&
        (!live || inbox || (prev.syncBaseUrl === eff.syncBaseUrl && prev.syncToken === eff.syncToken));
      if (unchanged) continue;
      this.slots.set(panel, {
        panel,
        dataMode: live ? 'live' : 'demo',
        reason,
        connector: live
          ? inbox
            ? new InboxConnector(panel, this.inbox)
            : this.liveConnector(panel, eff.syncBaseUrl!, eff.syncToken!)
          : // Keep the same DEMO connector when the panel stays on DEMO, so its fixtures don't change.
            old?.dataMode === 'demo'
            ? old.connector
            : new DemoConnector(panel, this.env.DEMO_POPULATION_SIZE),
      });
      if (logChanges || !prev)
        this.log.log(
          `${this.panels.shortName(panel)}: ${this.slots.get(panel)!.dataMode.toUpperCase()} (${this.slots.get(panel)!.reason})`,
        );
    }
  }

  /** The connector of a panel. An unknown code gets a DEMO connector with no fixtures. */
  get(panel: PanelCode): ConnectorSlot {
    let slot = this.slots.get(panel);
    if (!slot) {
      slot = {
        panel,
        dataMode: 'demo',
        reason: 'Unknown panel',
        connector: new DemoConnector(panel, this.env.DEMO_POPULATION_SIZE),
      };
      this.slots.set(panel, slot);
    }
    return slot;
  }

  /** Connectors of the active panels. Archived panels are left out (never synced). */
  all(): ConnectorSlot[] {
    return this.panels.codes().map((p) => this.get(p));
  }
}

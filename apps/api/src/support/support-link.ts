import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiEnv } from '@madp/config';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { API_ENV } from '../common/tokens.js';
import { AuditService } from '../audit/audit.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { IntakeAuth } from './intake-auth.js';
import { SupportStore } from './support-store.js';
import { SUPPORT_ENGINE_ACTOR } from './panel-gateway.js';

/**
 * Where a panel's member help desk stands with MADP's Ticket API:
 * - `linked`: the panel has MADP's address, its code and the current key, sent by MADP over the panel token;
 * - `not_offered`: the panel's image is older than contract 1.8.0 (deploy the new image, then Check contract);
 * - `demo`: the panel is not live, nothing is sent;
 * - `error`: the panel could not be reached or refused (detail says why).
 */
export type SupportLinkState = 'linked' | 'not_offered' | 'demo' | 'error';

export interface SupportLinkStatus {
  panel: string;
  state: SupportLinkState;
  madpUrl: string | null;
  keyLast4: string | null;
  linkedAt: string | null;
  checkedAt: string;
  detail: string | null;
}

interface PanelLink {
  linked?: boolean;
  source?: 'madp' | 'env' | null;
  madp_url?: string | null;
  panel_code?: string | null;
  key_last4?: string | null;
  linked_at?: string | null;
}

/** How often MADP checks every live panel's link (the support worker runs it). */
export const LINK_CHECK_MS = 5 * 60_000;

/**
 * One way for everything: the panel's member help desk learns where MADP is, which panel code to sign as and the key
 * to sign with from MADP itself, over the same panel token MADP already uses for every other panel call (Panel API
 * Contract 1.8.0, `admin.support.link`). Nobody copies a key or sets MADP_SUPPORT_* on the panel server.
 *
 * The key is the panel's intake key (Support settings): MADP makes it when there is none, and keeps one that already
 * exists, so a panel that still has the old key in its environment and the link agree. The link is checked every few
 * minutes and sent again whenever the panel's answer differs (new key, new address, a panel database restored).
 */
@Injectable()
export class SupportLinker {
  private readonly log = new Logger('SupportLinker');

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly store: SupportStore,
    private readonly registry: ConnectorRegistry,
    private readonly panelAdmin: PanelAdminService,
    private readonly audit: AuditService,
  ) {}

  /** MADP's public address. The gateway sends /api/ to the API, so the console's address is also the Ticket API's. */
  madpUrl(): string {
    return new URL(this.env.ADMIN_ORIGIN).origin;
  }

  /** The panel's intake key, made now (and kept encrypted) when the panel has none yet. */
  async key(panel: string, actor: string | null): Promise<string> {
    const k = await this.store.setting<{ createdAt: string }>(`intake.${panel}`);
    if (k.secret) return k.secret;
    const key = IntakeAuth.newKey();
    await this.store.saveSetting(
      `intake.${panel}`,
      { createdAt: new Date().toISOString(), auto: true },
      actor,
      key,
    );
    return key;
  }

  /** The last result for each panel, as the Support settings screen shows it. */
  async statuses(): Promise<Record<string, SupportLinkStatus | null>> {
    const out: Record<string, SupportLinkStatus | null> = {};
    for (const p of this.store.panels.codes())
      out[p] = (await this.store.setting<SupportLinkStatus>(`link.${p}`)).value;
    return out;
  }

  /**
   * Checks one panel and links it when needed. `actor` is the admin who pressed "Link now" (null for the schedule).
   * Never throws: a failure is the `error` state with the reason.
   */
  async check(panel: string, actor: string | null = null): Promise<SupportLinkStatus> {
    const base = { panel, checkedAt: new Date().toISOString() };
    let status: SupportLinkStatus;
    try {
      status = { ...base, ...(await this.link(panel, actor)) };
    } catch (e) {
      status = {
        ...base,
        state: 'error',
        madpUrl: null,
        keyLast4: null,
        linkedAt: null,
        detail: String(
          (e as { response?: { message?: string } }).response?.message ?? (e as Error).message,
        ).slice(0, 300),
      };
    }
    await this.remember(status, actor);
    return status;
  }

  /** Every panel, one after the other (the support worker's `link` schedule). */
  async runAll(): Promise<SupportLinkStatus[]> {
    const out: SupportLinkStatus[] = [];
    for (const p of this.store.panels.codes()) out.push(await this.check(p));
    return out;
  }

  private async link(
    panel: string,
    actor: string | null,
  ): Promise<Omit<SupportLinkStatus, 'panel' | 'checkedAt'>> {
    const none = { madpUrl: null, keyLast4: null, linkedAt: null };
    if (this.registry.get(panel).dataMode !== 'live')
      return { state: 'demo', ...none, detail: 'The panel is not live in MADP: nothing is sent.' };
    if (!this.panelAdmin.offers(panel, 'admin.support.link'))
      return {
        state: 'not_offered',
        ...none,
        detail:
          'The panel runs an image older than contract 1.8.0. Deploy its new image, then press Check contract on Panel connections.',
      };
    const url = this.madpUrl();
    const key = await this.key(panel, actor);
    const now = await this.panelAdmin.call<PanelLink>(panel, SUPPORT_ENGINE_ACTOR, 'GET', R.supportLink);
    const same =
      now?.linked === true &&
      now.source === 'madp' &&
      now.madp_url === url &&
      now.panel_code === panel &&
      now.key_last4 === key.slice(-4);
    if (same)
      return {
        state: 'linked',
        madpUrl: url,
        keyLast4: key.slice(-4),
        linkedAt: now.linked_at ?? null,
        detail: null,
      };
    const after = await this.panelAdmin.call<PanelLink>(
      panel,
      SUPPORT_ENGINE_ACTOR,
      'PUT',
      R.supportLink,
      undefined,
      {
        madp_url: url,
        panel_code: panel,
        key,
      },
    );
    if (after?.source !== 'madp' || after.key_last4 !== key.slice(-4))
      return { state: 'error', ...none, detail: 'The panel did not keep the link it was sent.' };
    await this.audit.record({
      actorId: actor,
      actorType: actor ? 'admin' : 'system',
      panel,
      action: 'support.intake_link.push',
      targetType: 'panel',
      targetId: panel,
      metadata: { madpUrl: url, keyLast4: key.slice(-4), before: now?.source ?? null },
    });
    this.log.log(`Linked ${panel.toUpperCase()}'s help desk to ${url} over the panel token`);
    return {
      state: 'linked',
      madpUrl: url,
      keyLast4: key.slice(-4),
      linkedAt: after.linked_at ?? null,
      detail: null,
    };
  }

  /** Saves the result when it changed (state, address, key or reason), so the schedule doesn't write every time. */
  private async remember(s: SupportLinkStatus, actor: string | null) {
    const prev = (await this.store.setting<SupportLinkStatus>(`link.${s.panel}`)).value;
    const strip = (x: SupportLinkStatus | null) =>
      x ? JSON.stringify({ ...x, checkedAt: null, linkedAt: null }) : null;
    if (prev && strip(prev) === strip(s) && Date.now() - Date.parse(prev.checkedAt) < 6 * 3_600_000) return;
    await this.store.saveSetting(`link.${s.panel}`, s, actor);
  }
}

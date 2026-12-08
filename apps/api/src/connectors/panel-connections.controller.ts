import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { tokenExpiry } from './token-expiry.js';
import { nextRenewAt, TokenRenewer } from './token-renewer.js';
import { and, eq, inArray } from 'drizzle-orm';
import type { ApiEnv } from '@madp/config';
import {
  PANEL_CONNECTION_FIELDS,
  PanelCode,
  PanelConnectionChange,
  PanelConnectionDecision,
  PanelConnectionTest,
  PanelTokenRenew,
  type PanelConnectionField,
  type PanelTokenPolicy,
  type PanelConnectionView,
} from '@madp/contracts';
import type { Request } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { AuthService } from '../auth/auth.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { API_ENV } from '../common/tokens.js';
import { Database } from '../db/database.js';
import { adminRoleGrants, adminUsers, brandSettings, panelConnections } from '../db/schema.js';
import { PanelAdminClient, PanelApiConnector } from '@madp/connectors';
import { REFERENCE_LISTS } from '../ingestion/reference-lists.js';
import {
  CORE_CAPABILITIES,
  runConformance,
  type Capability,
  type ConformanceReport,
} from '@madp/panel-contract';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { AuditService } from '../audit/audit.service.js';
import { ConnectorRegistry } from './connector-registry.js';
import { PanelDirectory } from '../panels/panel-directory.js';

type Patch = Omit<PanelConnectionChange, 'reason' | 'code'>;
type Row = typeof panelConnections.$inferSelect;

const SECRET_FIELDS: PanelConnectionField[] = ['syncToken', 'adminSecret'];
const hint = (s: string) => `…${s.slice(-4)}`;

/** Holds the Super Admin role on this brand (a grant for every brand counts). */
function isSuperAdminOn(p: Principal, panel: PanelCode) {
  return p.grants.some((g) => g.role === 'super_admin' && (g.brands === null || g.brands.includes(panel)));
}

/**
 * Panel connections: how MADP reaches each panel, set in the console instead of environment variables.
 *
 * Only a Super Admin on the brand changes a connection, and every change needs their authenticator code: a changed
 * base URL could send every signed admin call to another host. When the brand has another active Super Admin, the
 * change waits for that second person (four eyes). Tokens and secrets are field-encrypted, never returned and never
 * written to the audit trail; the screen shows only whether one is set and its last four characters.
 */
/** The question catalogue: no personal data, read by sync with the panel token. */
const CATALOGUE: readonly Capability[] = ['questions.read', 'options.read', 'questionnaires.read'];
/** One read of Check contract. Several run side by side; together they stay under the 50 s request deadline. */
const PROBE_TIMEOUT_MS = 15_000;

/**
 * Reads the question catalogue once, as sync reads it (GET /question, /profile, and /option/{name} for one question
 * that is not a location list), and says which of the wanted capabilities answered. Nothing read is kept.
 */
export async function readCatalogue(
  panel: PanelCode,
  baseUrl: string,
  token: string,
  wanted: readonly Capability[],
  fetchImpl?: typeof fetch,
): Promise<{ proven: Capability[]; reasons: Map<Capability, string> }> {
  const c = new PanelApiConnector(panel, {
    baseUrl,
    tenantHost: new URL(baseUrl).host,
    bearerToken: token,
    timeoutMs: PROBE_TIMEOUT_MS,
    maxRetries: 0,
    minIntervalMs: 0,
    ...(fetchImpl ? { fetchImpl } : {}),
  });
  const proven: Capability[] = [];
  const reasons = new Map<Capability, string>();
  const why = (e: unknown) => (e as Error).message;
  const needQuestions = wanted.includes('questions.read') || wanted.includes('options.read');
  const [qs, ps] = await Promise.allSettled([
    needQuestions ? c.listQuestions() : Promise.resolve([]),
    wanted.includes('questionnaires.read') ? c.listQuestionnaires() : Promise.resolve([]),
  ]);
  if (wanted.includes('questionnaires.read')) {
    if (ps.status === 'fulfilled') proven.push('questionnaires.read');
    else reasons.set('questionnaires.read', `GET /profile: ${why(ps.reason)}`);
  }
  if (!needQuestions) return { proven, reasons };
  if (qs.status === 'rejected') {
    reasons.set('questions.read', `GET /question: ${why(qs.reason)}`);
    if (wanted.includes('options.read'))
      reasons.set('options.read', 'not read: the question list did not answer');
    return { proven, reasons };
  }
  if (wanted.includes('questions.read')) proven.push('questions.read');
  if (wanted.includes('options.read')) {
    const small = qs.value.find((q) => !REFERENCE_LISTS.has(q.sourceQuestionId));
    if (!small) reasons.set('options.read', 'not read: the panel has no question to ask options for');
    else
      try {
        await c.listOptions(small.sourceQuestionId);
        proven.push('options.read');
      } catch (e) {
        reasons.set('options.read', `GET /option/${small.sourceQuestionId}: ${why(e)}`);
      }
  }
  return { proven, reasons };
}

@Controller('panel-connections')
export class PanelConnectionsController {
  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly registry: ConnectorRegistry,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly panels: PanelDirectory,
    private readonly renewer: TokenRenewer,
  ) {}

  @RequirePermissions('connectors.read')
  @Get()
  async list(@CurrentPrincipal() p: Principal): Promise<{ panels: PanelConnectionView[] }> {
    const rows = await this.database.db.select().from(panelConnections);
    const byPanel = new Map(rows.map((r) => [r.panel, r]));
    const ids = rows.flatMap((r) => [r.pendingBy, r.liveApprovedBy]).filter((x): x is string => Boolean(x));
    const names = new Map(
      ids.length
        ? (
            await this.database.db
              .select({ id: adminUsers.id, name: adminUsers.displayName })
              .from(adminUsers)
              .where(inArray(adminUsers.id, ids))
          ).map((a) => [a.id, a.name])
        : [],
    );
    return {
      panels: this.panels.codes().map((panel) => this.view(panel, byPanel.get(panel), p, names)),
    };
  }

  @Put(':panel')
  async change(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(new ZodPipe(PanelConnectionChange)) body: PanelConnectionChange,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    const { reason, code, ...patch } = body;
    const fields = PANEL_CONNECTION_FIELDS.filter((f) => patch[f] !== undefined);
    if (!fields.length) throw new BadRequestException('Nothing to change');
    this.checkUrls(patch);
    await this.requireCode(p, panel, code, req);
    const row = await this.row(panel);
    if (row?.pendingEnc)
      throw new ConflictException(
        'A change to this panel is waiting for approval. Approve or reject it first.',
      );

    if (await this.otherSuperAdmins(p.id, panel)) {
      await this.database.db
        .insert(panelConnections)
        .values({
          panel,
          pendingEnc: this.crypto.encrypt(JSON.stringify(patch)),
          pendingFields: fields,
          pendingBy: p.id,
          pendingAt: new Date(),
          pendingReason: reason,
          updatedBy: p.id,
        })
        .onConflictDoUpdate({
          target: panelConnections.panel,
          set: {
            pendingEnc: this.crypto.encrypt(JSON.stringify(patch)),
            pendingFields: fields,
            pendingBy: p.id,
            pendingAt: new Date(),
            pendingReason: reason,
          },
        });
      await this.record(req, panel, 'connections.change.proposed', reason, { fields });
      return { status: 'pending' as const, fields };
    }
    await this.applyPatch(panel, patch, p.id, req, reason, null);
    return { status: 'applied' as const, fields };
  }

  @Post(':panel/decision')
  @HttpCode(200)
  async decide(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(new ZodPipe(PanelConnectionDecision)) body: PanelConnectionDecision,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    const row = await this.row(panel);
    if (!row?.pendingEnc || !row.pendingBy)
      throw new NotFoundException('No change is waiting for this panel');
    // The proposer may withdraw their own change, but only someone else may approve it.
    if (body.decision === 'approve' && row.pendingBy === p.id) {
      await this.record(req, panel, 'authz.denied', body.reason, { missing: ['four_eyes'] }, 'denied');
      throw new ForbiddenException('A second Super Admin approves this change');
    }
    await this.requireCode(p, panel, body.code, req);
    const patch = JSON.parse(this.crypto.decrypt(row.pendingEnc)!) as Patch;
    await this.database.db
      .update(panelConnections)
      .set({ pendingEnc: null, pendingFields: null, pendingBy: null, pendingAt: null, pendingReason: null })
      .where(eq(panelConnections.panel, panel));
    if (body.decision === 'reject') {
      await this.record(req, panel, 'connections.change.rejected', body.reason, {
        fields: row.pendingFields ?? [],
        proposedBy: row.pendingBy,
      });
      return { status: 'rejected' as const };
    }
    await this.applyPatch(panel, patch, p.id, req, body.reason, row.pendingBy);
    return { status: 'applied' as const, fields: row.pendingFields ?? [] };
  }

  /**
   * Renew the panel token now, with the lifetime saved on this panel (Panel API Contract 1.5.0, admin.token). Super
   * Admin with an authenticator code. No second person: it keeps the same panel, address and approved lifetime, only
   * the token changes. Changing the lifetime itself is a normal change (four eyes).
   */
  @Post(':panel/token/renew')
  @HttpCode(200)
  async renewToken(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(new ZodPipe(PanelTokenRenew)) body: PanelTokenRenew,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    await this.requireCode(p, panel, body.code, req);
    return this.renewer.renew(panel, { actor: p.id, auto: false, reason: body.reason, request: req });
  }

  /**
   * Checks that MADP can reach the panel's changes feed with the given (or saved) address and token. Super Admin
   * only, because it makes MADP call an address the admin typed. Nothing is saved except the result.
   */
  @Post(':panel/test')
  @HttpCode(200)
  async test(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(new ZodPipe(PanelConnectionTest)) body: PanelConnectionTest,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    this.checkUrls(body);
    const cur = this.registry.connection(panel);
    const url = body.syncBaseUrl ?? cur.syncBaseUrl;
    const token = body.syncToken ?? cur.syncToken;
    if (!url || !token) throw new BadRequestException('Enter the panel address and its token first');
    const health = await this.registry.liveConnector(panel, url, token).health();
    const ok = health.state === 'healthy';
    const message = ok
      ? `Reached in ${health.latencyMs} ms`
      : (health.message ?? 'Not reachable').slice(0, 300);
    await this.database.db
      .insert(panelConnections)
      .values({ panel, lastTestAt: new Date(), lastTestOk: ok, lastTestMessage: message })
      .onConflictDoUpdate({
        target: panelConnections.panel,
        set: { lastTestAt: new Date(), lastTestOk: ok, lastTestMessage: message },
      });
    await this.record(req, panel, 'connections.test', undefined, { ok, host: new URL(url).host });
    return { ok, message, latencyMs: health.latencyMs };
  }

  /**
   * Check contract: reads the panel's GET /api/v1/contract (MADP Panel API Contract) with the saved sync token, and with
   * a signed call when the admin API is set, and saves the declared version and capabilities. From then on MADP calls
   * only what the panel declared. The answer holds no personal data. A failed check keeps the last good answer out:
   * MADP falls back to the shared backend's capabilities.
   */
  @Post(':panel/contract-check')
  @HttpCode(200)
  async contractCheck(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    const cur = this.registry.connection(panel);
    const origin = await this.origin(panel);
    if (!(cur.syncBaseUrl && cur.syncToken) && !(this.registry.adminConfig(panel) && origin))
      throw new BadRequestException('Save the panel address and its token (or the admin API) first');
    // The read and sync routes and the signed admin API may run on different backends (today the T2O backend and the
    // MFR admin image). Each declares what it serves; together they must cover the core capabilities.
    const problems: string[] = [];
    const found: {
      version: string;
      implementation: string | null;
      capabilities: Capability[];
      brands: string[];
    }[] = [];
    let unknown = 0;
    if (cur.syncBaseUrl && cur.syncToken) {
      const c = await this.registry
        .liveConnector(panel, cur.syncBaseUrl, cur.syncToken)
        .discover({ requireCore: false });
      problems.push(...c.problems.map((x) => `Sync: ${x}`));
      if (c.ok && c.discovery) {
        found.push({
          version: c.discovery.version,
          implementation: c.discovery.implementation?.name ?? null,
          capabilities: c.capabilities,
          brands: c.discovery.brands.map((b) => b.origin),
        });
        unknown += c.unknown.length;
      }
    }
    // The admin API as the screens reach it: with the panel token first (all three panels take it; T2O and MHO take
    // nothing else), then signed with the secret if the panel refuses the token. A stale secret, saved here or set in
    // the server's PANEL_ADMIN_API_SECRET, then can't fail the check. Without a separate admin address this is the
    // sync address, which the sync check above already read, so it is checked only when it is a different place.
    const admin = this.registry.adminConfig(panel);
    if (admin && origin && (cur.adminBaseUrl || !(cur.syncBaseUrl && cur.syncToken))) {
      const ask = (cred: { secret: string } | { token: string }) =>
        new PanelAdminClient(panel, { baseUrl: admin.baseUrl, origin, ...cred }).discover(p.id, {
          requireCore: false,
        });
      let c = await ask(admin.token ? { token: admin.token } : { secret: admin.secret! });
      if (!c.ok && admin.token && admin.secret && [401, 403, 404].includes(c.httpStatus ?? 0)) {
        const signed = await ask({ secret: admin.secret });
        // keep the token's answer when the secret is refused too: it says more than the secret's 401
        if (signed.ok || ![401, 403].includes(signed.httpStatus ?? 0)) c = signed;
      }
      problems.push(...c.problems.map((x) => `Admin API: ${x}`));
      if (c.ok && c.discovery) {
        if (!c.discovery.brands.some((b) => b.origin === origin))
          problems.push(`Admin API: ${origin} is not one of the brands it serves`);
        found.push({
          version: c.discovery.version,
          implementation: c.discovery.implementation?.name ?? null,
          capabilities: c.capabilities,
          brands: c.discovery.brands.map((b) => b.origin),
        });
        unknown += c.unknown.length;
      }
    }
    const capabilities = [...new Set(found.flatMap((f) => f.capabilities))];
    let missingCore = CORE_CAPABILITIES.filter((c) => !capabilities.includes(c));
    // A backend can serve the read and sync routes and still leave them out of its answer: MFR's backend declares only
    // its admin API (its contract.js says the T2O backend declares the rest, but MFR runs its own). MADP then reads
    // those routes once, read-only, with the sync token, and counts a capability that answered.
    // - The question catalogue (questions, options, questionnaires) is read the way sync reads it: the same connector and
    //   the same tolerant mapping, so a real bank with null fields counts, and options are read for one small question,
    //   never a location list such as city (129k options).
    // - The member-data feeds go through the conformance kit, under its rules (only once live sync is approved). A
    //   capability whose every route answered correctly counts as served.
    // Both run side by side, each read with a short timeout and no retry, so the whole check stays under the deadline.
    let proven: Capability[] = [];
    const reasons = new Map<Capability, string>();
    if (found.length && missingCore.length && cur.syncBaseUrl && cur.syncToken) {
      const catalogue = missingCore.filter((c) => CATALOGUE.includes(c));
      const feeds = missingCore.filter((c) => !CATALOGUE.includes(c));
      const [cat, probe] = await Promise.all([
        catalogue.length
          ? readCatalogue(panel, cur.syncBaseUrl, cur.syncToken, catalogue)
          : { proven: [] as Capability[], reasons: new Map<Capability, string>() },
        feeds.length
          ? runConformance({
              baseUrl: cur.syncBaseUrl,
              syncToken: cur.syncToken,
              allowPersonalData: cur.liveApproved,
              requireCore: false,
              probeUndeclared: feeds,
              timeoutMs: PROBE_TIMEOUT_MS,
            })
          : null,
      ]);
      const fromKit = feeds.filter((cap) => {
        const checks = probe?.results.filter((r) => r.capability === cap) ?? [];
        const bad = checks.find((r) => r.status !== 'pass');
        if (bad?.status === 'fail') reasons.set(cap, bad.detail);
        return checks.length > 0 && !bad;
      });
      for (const [cap, why] of cat.reasons) reasons.set(cap, why);
      proven = missingCore.filter((c) => cat.proven.includes(c) || fromKit.includes(c));
      capabilities.push(...proven);
      missingCore = missingCore.filter((c) => !proven.includes(c));
    }
    if (found.length && missingCore.length)
      problems.push(
        `Missing core capabilities: ${missingCore
          .map((c) => (reasons.has(c) ? `${c} (${reasons.get(c)!.slice(0, 90)})` : c))
          .join(
            ', ',
          )}${cur.liveApproved ? '' : ' (member-data routes are read only once live sync is approved)'}`,
      );
    const ok = found.length > 0 && problems.length === 0;
    // the lowest version speaks for the panel: MADP must not use anything newer than every backend knows
    const version =
      found.map((f) => f.version).sort((x, y) => x.localeCompare(y, 'en', { numeric: true }))[0] ?? null;
    // What the panel answered, failed or not: the version tells which build is running.
    const answered = found
      .map(
        (f) =>
          `${f.implementation ?? 'panel'} answered contract ${f.version} with ${f.capabilities.length} capabilities`,
      )
      .join(' · ');
    const provenNote = proven.length
      ? `${proven.length} more not declared but read successfully (${proven.join(', ')})`
      : '';
    const message = ok
      ? `Contract ${version}, ${capabilities.length} capabilities${unknown ? `, ${unknown} newer ones ignored` : ''}${provenNote ? `; ${provenNote}` : ''}`
      : [answered, provenNote, ...problems].filter(Boolean).join(' · ').slice(0, 500) || 'No answer';
    const set = {
      contractCheckedAt: new Date(),
      contractOk: ok,
      contractMessage: message,
      contractVersion: ok ? version : null,
      contractImplementation: ok
        ? [...new Set(found.map((f) => f.implementation).filter(Boolean))].join(' + ') || null
        : null,
      contractCapabilities: ok ? capabilities : null,
      contractBrands: ok ? [...new Set(found.flatMap((f) => f.brands))] : null,
    };
    await this.database.db
      .insert(panelConnections)
      .values({ panel, ...set })
      .onConflictDoUpdate({ target: panelConnections.panel, set });
    await this.registry.reload();
    await this.record(req, panel, 'connections.contract.check', undefined, {
      ok,
      version: set.contractVersion,
      capabilities: set.contractCapabilities?.length ?? 0,
    });
    return { ok, message, version: set.contractVersion, capabilities: set.contractCapabilities ?? [] };
  }

  /**
   * Runs the conformance kit against the panel: read-only, it never calls a route that writes. Routes that return
   * personal data are probed (limit 1-2, nothing kept) only once live sync is approved for the panel, which is the
   * owner's approval to read its data. The saved report holds check names and short details, never records.
   */
  @Post(':panel/conformance')
  @HttpCode(200)
  async conformance(
    @CurrentPrincipal() p: Principal,
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Req() req: Request,
  ) {
    await this.requireSuperAdmin(p, panel, req);
    const cur = this.registry.connection(panel);
    const origin = await this.origin(panel);
    // One run per backend: the sync routes with the token, and the admin API as the screens reach it (signed when a
    // secret is saved, else, or when the panel refuses signed calls as T2O and MHO do, with the token). When both are
    // on one host they are tested in one run.
    const runs: { label: string; report: ConformanceReport }[] = [];
    const admin = this.registry.adminConfig(panel);
    const adminOn = admin && origin ? admin.baseUrl : null;
    const adminCreds = admin
      ? {
          ...(admin.secret ? { adminSecret: admin.secret } : {}),
          ...(admin.token ? { adminToken: admin.token } : {}),
          origin: origin!,
        }
      : {};
    const sameHost = Boolean(
      adminOn && cur.syncBaseUrl && new URL(adminOn).host === new URL(cur.syncBaseUrl).host,
    );
    if (cur.syncBaseUrl && cur.syncToken)
      runs.push({
        label: 'Sync',
        report: await runConformance({
          baseUrl: cur.syncBaseUrl,
          syncToken: cur.syncToken,
          ...(sameHost ? adminCreds : {}),
          allowPersonalData: cur.liveApproved,
          requireCore: false,
          // the core read and sync routes are checked even when the panel left them out of its answer (MFR)
          probeUndeclared: CORE_CAPABILITIES,
          // options are read for a small question, never a location list (city holds over 100k options)
          skipOptionsOf: REFERENCE_LISTS,
        }),
      });
    if (adminOn && !sameHost)
      runs.push({
        label: 'Admin API',
        report: await runConformance({
          baseUrl: adminOn,
          ...adminCreds,
          allowPersonalData: cur.liveApproved,
          requireCore: false,
        }),
      });
    if (!runs.length) throw new BadRequestException('Save the panel token or the admin API secret first');
    const split = runs.length > 1;
    const results = runs.flatMap((r) =>
      r.report.results.map((x) => ({
        ...x,
        id: split ? `${r.label === 'Sync' ? 'sync' : 'admin'}:${x.id}` : x.id,
        title: split ? `${r.label}: ${x.title}` : x.title,
        detail: x.detail.slice(0, 300),
      })),
    );
    const counts = { pass: 0, fail: 0, warn: 0, skip: 0 };
    for (const r of results) counts[r.status]++;
    const report = {
      conformant: counts.fail === 0,
      counts,
      finishedAt: new Date().toISOString(),
      baseHost: runs.map((r) => r.report.baseHost).join(' + '),
    };
    const stored = {
      at: report.finishedAt,
      conformant: report.conformant,
      counts: report.counts,
      personalDataProbed: cur.liveApproved,
      results,
    };
    await this.database.db
      .insert(panelConnections)
      .values({ panel, conformanceReport: stored, conformanceAt: new Date() })
      .onConflictDoUpdate({
        target: panelConnections.panel,
        set: { conformanceReport: stored, conformanceAt: new Date() },
      });
    await this.record(req, panel, 'connections.contract.conformance', undefined, {
      conformant: report.conformant,
      counts: report.counts,
      personalDataProbed: cur.liveApproved,
      host: report.baseHost,
    });
    return stored;
  }

  // ---- helpers ------------------------------------------------------------------------------------------------------

  /** The brand hostname the signed calls carry (first origin in Brands & settings). */
  private async origin(panel: PanelCode): Promise<string | null> {
    const row = await this.database.db.query.brandSettings.findFirst({
      where: eq(brandSettings.panel, panel),
    });
    return row?.origins[0] ?? null;
  }

  private view(
    panel: PanelCode,
    row: Row | undefined,
    p: Principal,
    names: Map<string, string>,
  ): PanelConnectionView {
    const eff = this.registry.connection(panel);
    const slot = this.registry.get(panel);
    const envHint = (s: string | undefined) => (s ? hint(s) : null);
    const expiry = eff.syncToken ? tokenExpiry(eff.syncToken) : null;
    const policy = (row?.tokenPolicy as PanelTokenPolicy | null | undefined) ?? null;
    return {
      panel,
      name: this.panels.name(panel),
      syncBaseUrl: { value: eff.syncBaseUrl ?? null, source: eff.source.syncBaseUrl },
      syncToken: {
        set: Boolean(eff.syncToken),
        hint: eff.source.syncToken === 'console' ? (row?.syncTokenHint ?? null) : envHint(eff.syncToken),
        source: eff.source.syncToken,
        expiry,
        policy,
        nextRenewAt: nextRenewAt(policy, expiry?.kind === 'date' ? expiry.at : null),
        lastRenew: row?.tokenRenewedAt
          ? {
              at: row.tokenRenewedAt.toISOString(),
              ok: Boolean(row.tokenRenewOk),
              message: row.tokenRenewMessage,
              auto: Boolean(row.tokenRenewAuto),
            }
          : null,
        renewOffered: this.registry.contract(panel).capabilities.includes('admin.token'),
      },
      adminBaseUrl: { value: eff.adminBaseUrl ?? null, source: eff.source.adminBaseUrl },
      adminSecret: {
        set: Boolean(eff.adminSecret),
        hint:
          eff.source.adminSecret === 'console' ? (row?.adminSecretHint ?? null) : envHint(eff.adminSecret),
        source: eff.source.adminSecret,
      },
      syncIntervalMinutes: { value: eff.syncIntervalMinutes, source: eff.source.syncIntervalMinutes },
      liveApproved: {
        value: eff.liveApproved,
        source: eff.source.liveApproved,
        by: row?.liveApprovedBy ? (names.get(row.liveApprovedBy) ?? null) : null,
        at: row?.liveApprovedAt?.toISOString() ?? null,
      },
      dataMode: slot.dataMode,
      reason: slot.reason,
      pending:
        row?.pendingEnc && row.pendingBy && row.pendingAt
          ? {
              fields: row.pendingFields ?? [],
              by: row.pendingBy,
              byName: names.get(row.pendingBy) ?? null,
              at: row.pendingAt.toISOString(),
              reason: row.pendingReason,
              mine: row.pendingBy === p.id,
            }
          : null,
      lastTest: row?.lastTestAt
        ? { at: row.lastTestAt.toISOString(), ok: Boolean(row.lastTestOk), message: row.lastTestMessage }
        : null,
      contract: {
        source: this.registry.contract(panel).source,
        version: this.registry.contract(panel).version,
        implementation: row?.contractOk ? (row.contractImplementation ?? null) : null,
        capabilities: this.registry.contract(panel).capabilities,
        brands: row?.contractOk ? (row.contractBrands ?? []) : [],
        lastCheck: row?.contractCheckedAt
          ? {
              at: row.contractCheckedAt.toISOString(),
              ok: Boolean(row.contractOk),
              message: row.contractMessage,
            }
          : null,
        conformance: (row?.conformanceReport as PanelConnectionView['contract']['conformance']) ?? null,
      },
      canChange: isSuperAdminOn(p, panel),
    };
  }

  private async row(panel: PanelCode) {
    return this.database.db.query.panelConnections.findFirst({ where: eq(panelConnections.panel, panel) });
  }

  private async applyPatch(
    panel: PanelCode,
    patch: Patch,
    actor: string,
    req: Request,
    reason: string,
    proposedBy: string | null,
  ) {
    const set: Partial<typeof panelConnections.$inferInsert> = { updatedBy: actor, updatedAt: new Date() };
    if (patch.syncBaseUrl !== undefined) set.syncBaseUrl = patch.syncBaseUrl;
    if (patch.adminBaseUrl !== undefined) set.adminBaseUrl = patch.adminBaseUrl;
    if (patch.syncIntervalMinutes !== undefined) set.syncIntervalMinutes = patch.syncIntervalMinutes;
    if (patch.tokenPolicy !== undefined) set.tokenPolicy = patch.tokenPolicy;
    if (patch.syncToken !== undefined) {
      set.syncTokenEnc = patch.syncToken === null ? null : this.crypto.encrypt(patch.syncToken);
      set.syncTokenHint = patch.syncToken === null ? null : hint(patch.syncToken);
    }
    if (patch.adminSecret !== undefined) {
      set.adminSecretEnc = patch.adminSecret === null ? null : this.crypto.encrypt(patch.adminSecret);
      set.adminSecretHint = patch.adminSecret === null ? null : hint(patch.adminSecret);
    }
    if (patch.liveApproved !== undefined) {
      set.liveApproved = patch.liveApproved;
      set.liveApprovedBy = patch.liveApproved ? (proposedBy ?? actor) : null;
      set.liveApprovedAt = patch.liveApproved ? new Date() : null;
    }
    const before = this.registry.connection(panel);
    const policyBefore = (await this.row(panel))?.tokenPolicy ?? null;
    await this.database.db
      .insert(panelConnections)
      .values({ panel, ...set })
      .onConflictDoUpdate({ target: panelConnections.panel, set });
    await this.registry.reload();
    const after = this.registry.connection(panel);
    // URLs, interval and the live switch are shown as values; secrets only as "changed" or "cleared".
    const shown = (c: typeof before, tokenPolicy: unknown) => ({
      syncBaseUrl: c.syncBaseUrl ?? null,
      adminBaseUrl: c.adminBaseUrl ?? null,
      syncIntervalMinutes: c.syncIntervalMinutes,
      liveApproved: c.liveApproved,
      // not "tokenPolicy": the audit masks any key that names a token
      renewPolicy: tokenPolicy,
    });
    const secrets = Object.fromEntries(
      SECRET_FIELDS.filter((f) => patch[f] !== undefined).map((f) => [
        f,
        patch[f] === null ? 'cleared' : 'changed',
      ]),
    );
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'connections.change.applied',
      panel,
      targetType: 'panel_connection',
      targetId: panel,
      before: shown(before, policyBefore),
      after: {
        ...shown(after, patch.tokenPolicy !== undefined ? patch.tokenPolicy : policyBefore),
        ...secrets,
      },
      reason,
      metadata: { proposedBy, dataMode: this.registry.get(panel).dataMode },
    });
  }

  /** https only; plain http is allowed outside production, for the local preview. */
  private checkUrls(patch: {
    syncBaseUrl?: string | null | undefined;
    adminBaseUrl?: string | null | undefined;
  }) {
    for (const u of [patch.syncBaseUrl, patch.adminBaseUrl]) {
      if (!u) continue;
      if (this.env.NODE_ENV === 'production' && !u.startsWith('https://'))
        throw new BadRequestException('Use an https:// address');
    }
  }

  private async otherSuperAdmins(self: string, panel: PanelCode): Promise<boolean> {
    const rows = await this.database.db
      .select({ id: adminUsers.id, brands: adminRoleGrants.brands })
      .from(adminRoleGrants)
      .innerJoin(adminUsers, eq(adminUsers.id, adminRoleGrants.adminId))
      .where(
        and(
          eq(adminRoleGrants.roleKey, 'super_admin'),
          eq(adminUsers.isActive, true),
          eq(adminUsers.mfaEnabled, true),
        ),
      );
    return rows.some((r) => r.id !== self && (!r.brands?.length || r.brands.includes(panel)));
  }

  private async requireSuperAdmin(p: Principal, panel: PanelCode, req: Request) {
    if (isSuperAdminOn(p, panel)) return;
    await this.record(req, panel, 'authz.denied', undefined, { missing: ['role:super_admin'] }, 'denied');
    throw new ForbiddenException('Only a Super Admin on this brand can change its connection');
  }

  private async requireCode(p: Principal, panel: PanelCode, code: string, req: Request) {
    if (await this.auth.confirmCode(p.id, code)) return;
    await this.record(req, panel, 'authz.denied', undefined, { missing: ['authenticator_code'] }, 'denied');
    throw new ForbiddenException({
      code: 'bad_code',
      message: 'That authenticator code is wrong or already used',
    });
  }

  private async record(
    req: Request,
    panel: PanelCode,
    action: string,
    reason: string | undefined,
    metadata: Record<string, unknown>,
    outcome?: 'denied',
  ) {
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      ...(outcome ? { outcome } : {}),
      panel,
      targetType: 'panel_connection',
      targetId: panel,
      ...(reason ? { reason } : {}),
      metadata,
    });
  }
}

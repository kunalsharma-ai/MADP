import { BadRequestException, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PanelAdminClient, PanelApiConnector } from '@madp/connectors';
import type { PanelCode } from '@madp/contracts';
import { CORE_CAPABILITIES, runConformance, type Capability } from '@madp/panel-contract';
import { Database } from '../db/database.js';
import { brandSettings, panelConnections } from '../db/schema.js';
import { REFERENCE_LISTS } from '../ingestion/reference-lists.js';
import { ConnectorRegistry } from './connector-registry.js';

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

/** What a panel declares it serves: read by Check contract, and when SampConnect is connected. */
@Injectable()
export class ContractCheck {
  constructor(
    private readonly database: Database,
    private readonly registry: ConnectorRegistry,
  ) {}

  /** `keepOnFailure`: a panel that does not answer right now keeps what an earlier check found. */
  async check(
    panel: PanelCode,
    actor: string,
    opts: { keepOnFailure?: boolean } = {},
  ): Promise<{ ok: boolean; message: string; version: string | null; capabilities: Capability[] }> {
    const cur = this.registry.connection(panel);
    const origin =
      (await this.database.db.query.brandSettings.findFirst({ where: eq(brandSettings.panel, panel) }))
        ?.origins[0] ?? null;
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
        new PanelAdminClient(panel, { baseUrl: admin.baseUrl, origin, ...cred }).discover(actor, {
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
    if (!ok && opts.keepOnFailure) return { ok, message, version: null, capabilities: [] };
    await this.database.db
      .insert(panelConnections)
      .values({ panel, ...set })
      .onConflictDoUpdate({ target: panelConnections.panel, set });
    await this.registry.reload();
    return { ok, message, version: set.contractVersion, capabilities: set.contractCapabilities ?? [] };
  }
}

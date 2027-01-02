import type { z } from 'zod';
import { CAPABILITIES, type Capability, type CapabilityInfo } from './capabilities.js';
import { checkDiscovery, type Discovery } from './discovery.js';
import { ADMIN_OPERATIONS, SYNC_OPERATIONS, fillPath, pathOf, type Operation } from './operations.js';
import {
  AdminList,
  AnswerRecord,
  ChangePage,
  ErrorEnvelope,
  MemberAnswerMap,
  MemberRecord,
  OptionRecord,
  ProfileRecord,
  QuestionRecord,
  ResponseRecord,
  RewardRecord,
  TombstoneRecord,
} from './records.js';
import { signedHeaders } from './signing.js';
import { CONTRACT_VERSION_HEADER, PANEL_CONTRACT_VERSION } from './version.js';

/**
 * The conformance kit. Any panel team runs it against their backend (`madp-panel-conformance`), and MADP runs it from
 * Panel connections. It only reads: no route that writes is ever called. Routes that return personal data are probed
 * only with `allowPersonalData` (the owner's live approval for that panel), with `limit` 1 or 2, and nothing they
 * return is kept: the report holds counts and problems, never records.
 */
export interface ConformanceOptions {
  baseUrl: string;
  /** Bearer token for the read and sync routes. */
  syncToken?: string;
  /** Shared secret of the signed admin routes. */
  adminSecret?: string;
  /**
   * The panel's admin token for the admin routes (contract 1.2.0: Bearer token plus `x-madp-origin`). Used when no
   * admin secret is given, or when the panel refuses signed calls (T2O and MHO take the token only). Usually the sync
   * token.
   */
  adminToken?: string;
  /** The brand hostname to sign for. Required with `adminSecret` or `adminToken`. */
  origin?: string;
  allowPersonalData?: boolean;
  /** False for a backend that serves only the signed admin API (core capabilities are then checked elsewhere). */
  requireCore?: boolean;
  /**
   * Capabilities to probe although the panel did not declare them. A panel can serve a route and still leave it out
   * of its discovery answer (MFR's backend serves the read and sync routes but declares only its admin API). Their
   * checks run like any declared one and say "not declared"; a pass is live evidence that the route works.
   */
  probeUndeclared?: readonly Capability[];
  /**
   * Question names whose options are not read for the options check (location lists such as `city` hold over 100k
   * options). The first other question is asked instead.
   */
  skipOptionsOf?: Iterable<string>;
  fetchImpl?: typeof fetch;
  /** Milliseconds. Injected in tests. */
  now?: () => number;
  timeoutMs?: number;
}

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'skip';

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  detail: string;
  capability?: Capability;
}

export interface ConformanceReport {
  contract: string;
  baseHost: string;
  startedAt: string;
  finishedAt: string;
  /** True when no check failed. Skipped checks don't count against it. */
  conformant: boolean;
  counts: Record<CheckStatus, number>;
  discovery: Pick<Discovery, 'version' | 'implementation' | 'brands' | 'capabilities'> | null;
  results: CheckResult[];
}

interface Answer {
  status: number;
  json: unknown;
  location: string | null;
}

const ACTOR = '00000000-0000-4000-8000-00000000c0de';

const refusedStatus = (s: number) => s === 401 || s === 403;

export async function runConformance(o: ConformanceOptions): Promise<ConformanceReport> {
  const startedAt = new Date(o.now?.() ?? Date.now()).toISOString();
  const results: CheckResult[] = [];
  const add = (r: CheckResult) => results.push(r);
  const doFetch = o.fetchImpl ?? fetch;
  const now = () => o.now?.() ?? Date.now();

  async function send(
    path: string,
    auth: 'none' | 'bearer' | 'signed' | { bearer: string } | { headers: Record<string, string> },
  ): Promise<Answer> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      [CONTRACT_VERSION_HEADER]: PANEL_CONTRACT_VERSION,
    };
    if (auth === 'bearer') headers.authorization = `Bearer ${o.syncToken}`;
    else if (auth === 'signed')
      Object.assign(
        headers,
        signedHeaders(o.adminSecret!, {
          method: 'GET',
          path,
          origin: o.origin!,
          actor: ACTOR,
          body: '',
          now: now(),
        }),
      );
    else if (typeof auth === 'object' && 'bearer' in auth) headers.authorization = `Bearer ${auth.bearer}`;
    else if (typeof auth === 'object') Object.assign(headers, auth.headers);
    try {
      const res = await doFetch(new URL(path, o.baseUrl), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(o.timeoutMs ?? 15_000),
      });
      const json = await res.json().catch(() => undefined);
      return { status: res.status, json, location: res.headers.get('location') };
    } catch (e) {
      return { status: 0, json: undefined, location: null, ...{ error: (e as Error).message } };
    }
  }

  const refused = (a: Answer) => refusedStatus(a.status);
  const isRedirect = (a: Answer) => a.status >= 300 && a.status < 400;
  const data = (a: Answer) => (a.json as { data?: unknown } | undefined)?.data;
  const success = (a: Answer) =>
    a.status === 200 && (a.json as { status?: string } | undefined)?.status === 'success';
  const problem = (s: z.ZodType, v: unknown) => {
    const r = s.safeParse(v);
    return r.success
      ? null
      : r.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.') || 'data'}: ${i.message}`)
          .join('; ');
  };
  const describe = (a: Answer) =>
    a.status === 0
      ? 'not reachable'
      : `HTTP ${a.status}${(a.json as { message?: string } | undefined)?.message ? `: ${String((a.json as { message: string }).message).slice(0, 120)}` : ''}`;

  // ---- 1. discovery --------------------------------------------------------------------------------------------
  const discoveryPath = pathOf('sync', 'contract');
  // The admin token as the admin routes take it (contract 1.2.0): Bearer plus the brand header.
  const tokenAuth =
    o.adminToken && o.origin
      ? { headers: { authorization: `Bearer ${o.adminToken}`, 'x-madp-origin': o.origin } }
      : null;
  let discoveryAuth: 'bearer' | 'signed' | { headers: Record<string, string> } | null = o.syncToken
    ? 'bearer'
    : o.adminSecret && o.origin
      ? 'signed'
      : tokenAuth;
  // A backend that serves only the admin API and takes the token, not a signed call: discover with the token.
  if (discoveryAuth === 'signed' && tokenAuth && refusedStatus((await send(discoveryPath, 'signed')).status))
    discoveryAuth = tokenAuth;
  let discovery: Discovery | null = null;
  let declared = new Set<Capability>();
  if (!discoveryAuth) {
    add({
      id: 'discovery.answers',
      title: 'Discovery answers',
      status: 'fail',
      detail: 'Give a sync token or an admin secret with an origin',
    });
  } else {
    const a = await send(discoveryPath, discoveryAuth);
    if (isRedirect(a)) {
      add({
        id: 'discovery.answers',
        title: 'Discovery answers',
        status: 'fail',
        detail: `Redirected to ${a.location ?? '?'}: a panel API must not redirect`,
      });
    } else if (!success(a)) {
      add({
        id: 'discovery.answers',
        title: 'Discovery answers',
        status: 'fail',
        detail: `GET ${discoveryPath}: ${describe(a)}`,
      });
    } else {
      const c = checkDiscovery(data(a), { requireCore: o.requireCore !== false });
      discovery = c.discovery ?? null;
      declared = new Set(c.capabilities);
      add({
        id: 'discovery.answers',
        title: 'Discovery answers',
        status: c.ok ? 'pass' : 'fail',
        detail: c.ok
          ? `Contract ${discovery!.version}, ${c.capabilities.length} capabilities${c.unknown.length ? ` (+${c.unknown.length} unknown, ignored)` : ''}`
          : c.problems.join('; '),
      });
      if (o.origin && discovery)
        add({
          id: 'discovery.origin',
          title: 'Brand is served',
          status: discovery.brands.some((b) => b.origin === o.origin) ? 'pass' : 'fail',
          detail: `${o.origin} ${discovery.brands.some((b) => b.origin === o.origin) ? 'is' : 'is not'} in brands (${discovery.brands.map((b) => b.origin).join(', ')})`,
        });
    }
  }

  // Undeclared capabilities the caller asked to probe anyway (only once the panel answered discovery).
  const probed = new Set<Capability>(
    discovery ? (o.probeUndeclared ?? []).filter((c) => !declared.has(c)) : [],
  );
  for (const c of probed) declared.add(c);
  const served = (a: Answer, c: Capability) =>
    a.status === 404
      ? probed.has(c)
        ? ' (not declared, and not served)'
        : ' (declared but not served)'
      : '';
  const undeclaredNote = (c: Capability) => (probed.has(c) ? ' (not declared by the panel; probed)' : '');

  // ---- 2. authentication ---------------------------------------------------------------------------------------
  let tokenOnly = false;
  {
    const a = await send(discoveryPath, 'none');
    // A 404 refuses too and gives nothing away (MFR hides its admin API that way when no signed secret is set), but
    // the contract asks for 401 or 403, so it is a warning, not a pass.
    add({
      id: 'auth.required',
      title: 'A call without credentials is refused',
      status: refused(a) ? 'pass' : a.status === 404 ? 'warn' : 'fail',
      detail: `GET ${discoveryPath} without credentials: ${describe(a)} (want 401 or 403)${a.status === 404 ? '. Refused with 404, which hides the route; nothing was returned' : ''}`,
    });
  }
  if (o.syncToken) {
    const a = await send(discoveryPath, { bearer: `${o.syncToken}x` });
    add({
      id: 'auth.bearer.wrong',
      title: 'A wrong token is refused',
      status: refused(a) ? 'pass' : 'fail',
      detail: `${describe(a)} (want 401 or 403)`,
    });
  }
  if (o.adminSecret && o.origin) {
    const sign = (over: { secret?: string; now?: number; origin?: string } = {}) =>
      signedHeaders(over.secret ?? o.adminSecret!, {
        method: 'GET',
        path: discoveryPath,
        origin: over.origin ?? o.origin!,
        actor: ACTOR,
        body: '',
        now: over.now ?? now(),
      });
    const good = sign();
    const first = await send(discoveryPath, { headers: good });
    // A panel whose signed calls are off answers them 401/403, or 404 as MFR does when it has no signed secret set.
    if (
      (refused(first) || first.status === 404) &&
      tokenAuth &&
      success(await send(discoveryPath, tokenAuth))
    ) {
      // The panel takes its admin token and no signed call at all (T2O and MHO). Contract 1.2.0 allows that, so this
      // is not a failure: the admin routes below are read with the token, and the signed checks don't apply.
      tokenOnly = true;
      add({
        id: 'auth.signed.valid',
        title: 'A signed call is accepted',
        status: 'warn',
        detail: `${describe(first)}. This panel takes only its admin token, which works, so the admin routes are checked with the token. The saved admin secret is not needed for this panel: clear it on Panel connections.`,
      });
      for (const [id, title] of [
        ['auth.signed.replay', 'A replayed nonce is refused'],
        ['auth.signed.wrong_secret', 'A wrong secret is refused'],
        ['auth.signed.stale', 'An old timestamp is refused'],
        ['auth.signed.origin', 'Changing the brand header breaks the signature'],
      ] as const)
        add({ id, title, status: 'skip', detail: 'The panel takes no signed calls' });
    } else {
      add({
        id: 'auth.signed.valid',
        title: 'A signed call is accepted',
        status: success(first) ? 'pass' : 'fail',
        detail: describe(first),
      });
      const replay = await send(discoveryPath, { headers: good });
      add({
        id: 'auth.signed.replay',
        title: 'A replayed nonce is refused',
        status: refused(replay) || replay.status === 409 ? 'pass' : 'fail',
        detail: `Same headers sent twice: ${describe(replay)} (want 409, or 401)`,
      });
      const wrong = await send(discoveryPath, { headers: sign({ secret: `${o.adminSecret}x` }) });
      add({
        id: 'auth.signed.wrong_secret',
        title: 'A wrong secret is refused',
        status: refused(wrong) ? 'pass' : 'fail',
        detail: describe(wrong),
      });
      const stale = await send(discoveryPath, { headers: sign({ now: now() - 600_000 }) });
      add({
        id: 'auth.signed.stale',
        title: 'An old timestamp is refused',
        status: refused(stale) ? 'pass' : 'fail',
        detail: `Timestamp 10 minutes old: ${describe(stale)}`,
      });
      const swapped = { ...sign(), 'x-madp-origin': `other.${o.origin}` };
      const tampered = await send(discoveryPath, { headers: swapped });
      add({
        id: 'auth.signed.origin',
        title: 'Changing the brand header breaks the signature',
        status: refused(tampered) ? 'pass' : 'fail',
        detail: describe(tampered),
      });
    }
  }

  // ---- 3. errors -----------------------------------------------------------------------------------------------
  if (discoveryAuth) {
    const a = await send('/api/v1/madp-contract-probe-unknown-route', discoveryAuth);
    const envelope = ErrorEnvelope.safeParse(a.json).success;
    // MFR's catch-all answers 200 {status:"error", message:"Fallback route: ..."}. MADP reads the envelope's status, so
    // it is never taken for data; it is a warning, not a failure.
    const errorAt200 = a.status === 200 && envelope;
    add({
      id: 'errors.not_found',
      title: 'An unknown route answers 404 with the error envelope',
      status: a.status === 404 ? (envelope ? 'pass' : 'warn') : errorAt200 ? 'warn' : 'fail',
      detail:
        a.status === 404
          ? envelope
            ? '404 {status:"error", message}'
            : '404 without the {status:"error", message} envelope'
          : errorAt200
            ? `${describe(a)}. The panel answers an unknown route with status "error" but HTTP 200 (want 404); MADP reads it as an error`
            : describe(a),
    });
  }

  // ---- 4. read and sync routes ---------------------------------------------------------------------------------
  const personal = (c: Capability) => Boolean((CAPABILITIES[c] as CapabilityInfo).personal);
  const gate = (op: Operation): string | null => {
    if (!declared.has(op.capability)) return 'not declared';
    if (personal(op.capability) && !o.allowPersonalData)
      return 'returns personal data: run with live approval to probe it';
    return null;
  };
  let firstQuestion: string | null = null;
  let firstMember: string | null = null;
  const feedItem: Record<string, z.ZodType> = {
    changesMembers: MemberRecord,
    changesAnswers: AnswerRecord,
    changesDeletions: TombstoneRecord,
    changesRewards: RewardRecord,
    changesResponses: ResponseRecord,
  };
  if (o.syncToken) {
    for (const op of SYNC_OPERATIONS) {
      if (op.resource === 'contract') continue;
      const title = `${op.method} ${op.path}`;
      const why = gate(op);
      if (why) {
        add({ id: `sync.${op.resource}`, title, status: 'skip', detail: why, capability: op.capability });
        continue;
      }
      let path: string;
      if (op.resource === 'option') {
        if (!firstQuestion) {
          add({
            id: `sync.${op.resource}`,
            title,
            status: 'skip',
            detail: 'No question to ask options for',
            capability: op.capability,
          });
          continue;
        }
        path = fillPath(op.path, { question: firstQuestion });
      } else if (op.resource === 'userProfile') {
        if (!firstMember) {
          add({
            id: `sync.${op.resource}`,
            title,
            status: 'skip',
            detail: 'No member id seen in the member feed',
            capability: op.capability,
          });
          continue;
        }
        path = fillPath(op.path, { id: firstMember });
      } else if (op.answer === 'changes') path = `${op.path}?limit=2`;
      else path = op.path;
      const a = await send(path, 'bearer');
      if (!success(a)) {
        add({
          id: `sync.${op.resource}`,
          title,
          status: 'fail',
          detail: `${describe(a)}${served(a, op.capability)}`,
          capability: op.capability,
        });
        continue;
      }
      const d = data(a);
      let issue: string | null = null;
      let note = '';
      if (op.answer === 'questions') {
        issue = Array.isArray(d) ? problem(QuestionRecord.array(), d) : 'data is not an array';
        if (!issue) {
          const skip = new Set(o.skipOptionsOf ?? []);
          firstQuestion = (d as { name: string }[]).find((q) => !skip.has(q.name))?.name ?? null;
          note = `${(d as unknown[]).length} questions`;
        }
      } else if (op.answer === 'options') {
        issue = Array.isArray(d) ? problem(OptionRecord.array(), d) : 'data is not an array';
        if (!issue) note = `${(d as unknown[]).length} options for "${firstQuestion}"`;
      } else if (op.answer === 'profiles') {
        issue = Array.isArray(d) ? problem(ProfileRecord.array(), d) : 'data is not an array';
        if (!issue) note = `${(d as unknown[]).length} questionnaires`;
      } else if (op.answer === 'members') {
        issue = Array.isArray(d) ? null : 'data is not an array';
        if (!issue && !firstMember && (d as { _id?: unknown }[])[0]?._id)
          firstMember = String((d as { _id: unknown }[])[0]!._id);
        if (!issue) note = `${(d as unknown[]).length} members (records not kept)`;
      } else if (op.answer === 'answerMap') {
        issue = problem(MemberAnswerMap, d);
        if (!issue) note = 'answers keyed by question name';
      } else if (op.answer === 'changes') {
        issue = problem(ChangePage(feedItem[op.resource]!), d);
        if (!issue) {
          const page = d as { items: { _id: unknown }[]; cursor?: string | null; more?: boolean };
          note = `${page.items.length} item(s) on the first page, more: ${page.more === true}`;
          if (op.resource === 'changesMembers' && page.items[0]) firstMember = String(page.items[0]._id);
          if (page.more && !page.cursor) issue = '`more` is true but there is no cursor';
          if (!issue && page.more && page.cursor) {
            const next = await send(`${op.path}?limit=2&cursor=${encodeURIComponent(page.cursor)}`, 'bearer');
            const p2 = data(next) as { items?: { _id: unknown }[] } | undefined;
            if (!success(next) || !Array.isArray(p2?.items)) issue = `second page: ${describe(next)}`;
            else if (p2.items.some((i) => page.items.some((j) => String(j._id) === String(i._id))))
              issue = 'the second page repeats an item of the first: the cursor does not move';
            else note += '; the cursor moves to a new page';
          }
          if (!issue) {
            const future = await send(
              `${op.path}?limit=2&since=${encodeURIComponent('2999-01-01T00:00:00.000Z')}`,
              'bearer',
            );
            const pf = data(future) as { items?: unknown[] } | undefined;
            if (!success(future) || !Array.isArray(pf?.items)) issue = `since=2999: ${describe(future)}`;
            else if (pf.items.length) issue = 'since a future date still returns items: `since` is ignored';
          }
        }
      }
      add({
        id: `sync.${op.resource}`,
        title,
        status: issue ? 'fail' : 'pass',
        detail: `${issue ?? note}${undeclaredNote(op.capability)}`,
        capability: op.capability,
      });
    }
  } else {
    add({ id: 'sync', title: 'Read and sync routes', status: 'skip', detail: 'No sync token given' });
  }

  // ---- 5. signed admin routes (reads only) ---------------------------------------------------------------------
  const adminAuth = o.adminSecret && o.origin && !tokenOnly ? ('signed' as const) : tokenAuth;
  const withToken = adminAuth !== null && adminAuth !== 'signed';
  if (adminAuth) {
    for (const op of ADMIN_OPERATIONS) {
      if (op.method !== 'GET' || op.path.includes('{') || op.resource === 'qbExport') continue;
      const title = `GET ${op.path}`;
      const why = gate(op);
      if (why) {
        add({ id: `admin.${op.resource}`, title, status: 'skip', detail: why, capability: op.capability });
        continue;
      }
      const path = op.query?.includes('limit') ? `${op.path}?limit=1` : op.path;
      const a = await send(path, adminAuth);
      const issue = !success(a)
        ? `${describe(a)}${served(a, op.capability)}`
        : op.answer === 'adminList'
          ? problem(AdminList, data(a))
          : null;
      add({
        id: `admin.${op.resource}`,
        title,
        status: issue ? 'fail' : 'pass',
        detail:
          (issue ?? `success envelope (records not kept)${withToken ? ', read with the admin token' : ''}`) +
          undeclaredNote(op.capability),
        capability: op.capability,
      });
    }
  } else {
    add({
      id: 'admin',
      title: 'Admin routes',
      status: 'skip',
      detail: 'No admin secret or admin token, with an origin, given',
    });
  }

  const counts: Record<CheckStatus, number> = { pass: 0, fail: 0, warn: 0, skip: 0 };
  for (const r of results) counts[r.status]++;
  return {
    contract: PANEL_CONTRACT_VERSION,
    baseHost: new URL(o.baseUrl).host,
    startedAt,
    finishedAt: new Date(now()).toISOString(),
    conformant: counts.fail === 0,
    counts,
    discovery: discovery
      ? {
          version: discovery.version,
          implementation: discovery.implementation,
          brands: discovery.brands,
          capabilities: discovery.capabilities,
        }
      : null,
    results,
  };
}

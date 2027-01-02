import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CONNECT_ACCESS_DEFAULT,
  type ConnectAccess,
  type ConnectAccessHistory,
  type ConnectAccessView,
  type ConnectDoorPage,
  type ConnectMergePage,
  type ConnectTwinPage,
  type ConnectOverview,
} from '@madp/contracts';
import { CORE_CAPABILITIES, PANEL_CONTRACT_VERSION, SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ageOn, connectName } from '../src/connect/connect-people.js';
import { Connect } from '../src/connect/connect.service.js';
import { ConnectAccessControl } from '../src/connect/connect-access.service.js';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { FieldCrypto } from '../src/crypto/field-crypto.js';
import { IdentityService } from '../src/identity/identity.service.js';
import { IngestionService } from '../src/ingestion/ingestion.service.js';
import { Mongo } from '../src/mongo/mongo.js';
import { startTestApp } from './helpers.js';

/**
 * Connect (SampConnect) run from MADP for T2O, MFR and MHO. A stand-in for SampConnect keeps its admin API's shapes
 * (its docs/panel-network.md) and one for the panels keeps contract 1.22.0. What is tested is MADP's part: who gets an
 * account, one per person, what leaves MADP, the switches, retries, roles and the audit trail. People are made up.
 */
const BRANDS = ['t2o', 'mfr', 'mho'] as const;
type Brand = (typeof BRANDS)[number];
const PANEL_TOKEN = 'demo-panel-admin-token-0123456789';
const KEY = 'scmadp_demo-madp-connect-key-0123456789abcdef';
/** What SampConnect's Console gives (its packages/contracts/src/partner.ts → makeConnectionCode). */
const codeFor = (url: string, k = KEY) =>
  `scc1_${Buffer.from(JSON.stringify({ u: `${url}/api`, k })).toString('base64url')}`;
const REASON = 'Asked for by the owner';
const NOTICE = {
  title: 'Meet people in Connect',
  message: 'Your name will be shown to other members. You can say no.',
};

interface Person {
  personId: string;
  displayName: string;
  audience: string;
  active: boolean;
  accounts: { panel: string; externalUserId: string }[];
  noticeAt: string | null;
  optedOutAt: string | null;
  guardianConsentAt: string | null;
  groups: string[];
  host: boolean;
  mergedFrom: string[];
  emailKeys?: string[];
}
interface SentAccess {
  types: string[];
  countriesOff: string[];
  rules: { allow: boolean; countries: string[]; categories: string[] }[];
  members: { on: string[]; off: string[] };
}
const readBody = (req: IncomingMessage) =>
  new Promise<Buffer>((r) => {
    const c: Buffer[] = [];
    req.on('data', (d: Buffer) => c.push(d));
    req.on('end', () => r(Buffer.concat(c)));
  });
const listen = async (s: Server) => {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

function fakeConnect() {
  const people = new Map<string, Person>();
  const panels = new Map<string, Record<string, unknown>>();
  const keys = new Map<string, string>();
  const settings: Record<string, unknown> = {
    enabled: false,
    sectionsOff: [],
    sectionsOffFor: {},
    // an older SampConnect still names what is gone
    teenSections: ['games'],
    connectionRequests: true,
    messaging: true,
    attachments: true,
    maxFileBytes: 1048576,
    noticeDays: 14,
  };
  const calls: { method: string; path: string; actor: string; body: unknown }[] = [];
  const ctl = {
    fail: new Set<string>(),
    down: false,
    slow: 0,
    answeredBy: '',
    door: [] as { panel: string; externalUserId: string; state: string; at: string }[],
    old: false,
    checks: null as object[] | null,
    mediaAt: 'https://connect.example.invalid/api',
    mediaType: 'image/png',
    wanted: [] as string[],
    /** Those who are not in SampConnect after all. */
    notJoined: new Set<string>(),
    /** Two accounts with one e-mail, with MADP's persons behind them. */
    twin: null as { ids: [string, string]; persons: [string | null, string | null]; blocks: string[] } | null,
    merged: [] as { id: string; a: string; b: string; reason: string; state: string }[],
  };
  const options = {
    attributes: [
      { id: 'gamer', label: 'Gamer', group: 'consumer', credential: false, active: true, words: ['games'] },
    ] as Record<string, unknown>[],
    badges: [
      { id: 'hiring', label: 'Hiring', meanings: ['hiring'], color: 'violet', active: true },
    ] as Record<string, unknown>[],
    badgesOn: true,
    customBadges: true,
    verificationOn: true,
    segments: ['consumer', 'professional', 'healthcare', 'caregiver', 'patient'],
    peopleFilters: ['countries', 'status', 'skills'],
  };
  const security = {
    days: 30,
    checked: 9,
    removed: 2,
    reported: 1,
    pending: 1,
    mistakes: 0,
    perDay: [],
    policy: {
      links: { scan: true, warn: true, reports: true, keepDays: 365 },
      rules: { shortLinks: 'warn', unreachable: 'warn', newDomains: 'warn', downloads: 'block' },
      trustedDomains: ['youtube.com'],
      blockedDomains: [] as string[],
    },
    lists: [],
  };
  const linkRecord = {
    id: 'demo-link-1',
    ref: 'SEC-DEMO0001',
    website: 'new-scam.example',
    status: 'held',
    address: null,
    sender: { personId: 'demo-person', name: 'Demo Member' },
  };
  const check = {
    id: `${'a'.repeat(24)}:cardiologist`,
    userId: 'a'.repeat(24),
    displayName: 'Demo Member',
    attributeId: 'cardiologist',
    label: 'Cardiologist',
    note: 'Register number 123',
    askedAt: '2026-12-29T03:00:00.000Z',
    state: 'waiting',
    decidedAt: null as string | null,
    decidedBy: null as string | null,
    answer: null as string | null,
  };
  const AT = '2026-12-29T03:00:00.000Z';
  const grievances = ['t2o', 'mfr', 'mho'].map((panel, i) => ({
    ticket: `SC-2026-00000${i + 1}`,
    panel,
    externalUserId: `demo-${panel}`,
    personId: 'demo-person',
    displayName: 'Demo Member',
    audience: 'adult',
    kind: 'privacy',
    text: 'Demo complaint words',
    state: 'new',
    createdAt: AT,
    ackDueAt: AT,
    dueAt: AT,
    acknowledgedAt: null,
    resolvedAt: null,
    overdue: true,
    replies: [] as { text: string; at: string; by: string }[],
  }));
  const support = ['t2o', 'mfr', 'mho'].map((panel) => ({
    chatId: `${panel}:demo-${panel}`,
    panel,
    externalUserId: `demo-${panel}`,
    personId: 'demo-person',
    displayName: 'Demo Member',
    audience: 'adult',
    state: 'open',
    waiting: true,
    unread: 1,
    last: { from: 'member', text: 'Where are my points?', at: AT },
    waitingSince: AT,
    late: panel === 'mfr',
    assignedTo: null as string | null,
  }));
  const broadcasts: Record<string, unknown>[] = [];
  const stateOf = (p: Person) =>
    !p.active ? 'off' : p.audience === 'teen' ? (p.guardianConsentAt ? 'teen' : 'guardian') : 'waiting';
  const jobSettings: Record<string, unknown> = {
    enabled: true,
    posting: true,
    discovery: true,
    applications: true,
    comments: true,
    questions: true,
    alerts: true,
    review: 'marked',
    postsPerDay: 5,
    openJobs: 50,
    applicationsPerDay: 30,
    commentsPerHour: 20,
    alertsPerDay: 3,
    keepDays: 0,
    offCategories: [],
    offTypes: [],
    offExperience: [],
    offCurrencies: [],
  };
  const jobCompany = {
    companyId: 'demo-company-1',
    name: 'Demo company',
    website: 'https://company.example.invalid',
    by: { userId: 'demo-poster', name: 'Demo Member' },
    openJobs: 1,
    verified: false,
    createdAt: AT,
  };
  const HEX = 'c'.repeat(24);
  const postSettings: Record<string, unknown> = { enabled: true, comments: true, videoMaxMb: 100 };
  const community: Record<string, unknown> = { communityId: HEX, name: 'Consumer', groups: ['g1'], posts: 0 };
  const job = {
    jobId: 'demo-job-1',
    title: 'Demo sales executive',
    company: 'Demo company',
    place: 'Delhi, India',
    type: 'full_time',
    by: { userId: 'demo-poster', name: 'Demo Member' },
    status: 'open',
    postedAt: AT,
    deadline: AT,
    applications: 2,
    comments: 1,
    reports: 0,
    removedReason: null,
    marks: [],
    featured: false,
    verified: false,
  };
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const no = (status: number, message: string) => send(status, { error: { code: 'X', message } });
    const auth = String(req.headers.authorization ?? '').replace('Bearer ', '');
    const path = req.url!.replace('/api/v1/panel-network', '');
    const json =
      req.headers['content-type'] === 'application/json' && raw.length ? JSON.parse(raw.toString()) : raw;
    if (req.url === '/api/v1/files/t1/a-1?exp=99&sig=ab_c') {
      res.writeHead(200, { 'content-type': ctl.mediaType });
      return res.end('photo');
    }
    if (path === '/launch') {
      const panel = [...keys].find(([, k]) => k === auth)?.[0];
      if (!panel) return no(401, 'Unknown key');
      return send(200, {
        url: `https://connect.example.invalid/launch#code=${panel}-${json.externalUserId}`,
        code: 'x',
        expiresAt: '',
      });
    }
    if (auth !== KEY) return no(401, 'Wrong key');
    if (ctl.down) return no(500, 'Down');
    calls.push({ method: req.method!, path, actor: String(req.headers['x-madp-actor']), body: json });
    const p = path.replace('/admin/', '');
    let m: RegExpExecArray | null;
    if (p === 'settings') {
      if (req.method === 'PATCH') Object.assign(settings, json);
      return send(200, settings);
    }
    if (p === 'knocks' && !ctl.old) return send(200, { knocks: ctl.door });
    if (p.startsWith('country-checks') && ctl.checks)
      return send(200, { total: ctl.checks.length, page: 1, pageSize: 50, items: ctl.checks });
    if (p === 'email-salt' && !ctl.old) return send(200, { salt: 'demo-salt' });
    if (/^(twins|merges)/.test(p) && !ctl.old) {
      const counts = { chats: 1, messages: 2, connections: 3, posts: 0, follows: 0, games: 0, points: 40 };
      const record = (x: (typeof ctl.merged)[number]) => ({
        ...{ id: x.id, keepUserId: x.a, fromUserId: x.b, displayName: 'Demo Member', by: 'admin' },
        ...{ byId: `madp:${String(req.headers['x-madp-actor'])}`, reason: x.reason, state: x.state, at: AT },
        ...{ undoUntil: AT, undoneAt: null, counts, leftAsIs: 0 },
      });
      const { twin } = ctl;
      if (p.startsWith('twins?'))
        return send(200, {
          ...{ total: twin ? 1 : 0, page: 1, pageSize: 25 },
          twins: twin
            ? [
                {
                  ...{ id: 'demo-pair', userIds: twin.ids, names: ['Demo A', 'Demo B'], at: AT },
                  ...{ kinds: ['panel', 'panel'], personIds: twin.persons, email: 'd•••@example.invalid' },
                },
              ]
            : [],
        });
      if (p.startsWith('merges?'))
        return send(200, { total: 1, page: 1, pageSize: 25, merges: ctl.merged.map(record) });
      if (p.startsWith('twins/preview')) {
        if (!twin) return no(409, 'These two accounts don’t have the same email');
        const side = (i: 0 | 1) => ({
          ...{ userId: twin.ids[i], displayName: 'Demo Member', kind: 'panel', createdAt: AT, counts },
        });
        return send(200, {
          ...{ keep: side(0), from: side(1), blocks: twin.blocks, undoDays: 30 },
          keepPersonIds: [twin.persons[0]].filter(Boolean),
          fromPersonIds: [twin.persons[1]].filter(Boolean),
        });
      }
      if (p === 'merges') {
        ctl.merged.push({ id: 'demo-merge', state: 'done', ...json });
        ctl.twin = null;
        return send(200, record(ctl.merged.at(-1)!));
      }
      if (p === 'merges/demo-merge/undo') {
        ctl.merged[0]!.state = 'undone';
        return send(200, record(ctl.merged[0]!));
      }
      return no(404, 'Merge');
    }
    if (p === 'basics/wanted' && !ctl.old) return send(200, { personIds: ctl.wanted });
    if (p === 'basics')
      return send(200, {
        outcomes: (json.people as { personId: string }[]).map(({ personId }) => {
          ctl.wanted = ctl.wanted.filter((x) => x !== personId);
          return { personId, result: ctl.notJoined.has(personId) ? 'not_joined' : 'saved' };
        }),
      });
    if (p === 'profile-options' && !ctl.old) {
      if (req.method === 'PATCH') Object.assign(options, json);
      return send(200, options);
    }
    if (p.startsWith('community-posts') && !ctl.old) {
      const at = p.replace(/^community-posts\/?/, '').split('?')[0]!;
      if (at === 'settings') {
        if (req.method === 'PATCH') Object.assign(postSettings, json);
        return send(200, postSettings);
      }
      if (at === 'communities' && req.method === 'GET') return send(200, [community]);
      if (at.startsWith('communities')) {
        if (req.method !== 'DELETE' && !at.endsWith('order')) Object.assign(community, json);
        return send(200, community);
      }
      if (at === 'reach') return send(200, { members: 7 });
      if (at === 'delete') return send(200, { deleted: json.ids.length });
      if (at === 'media') return send(200, { mediaId: HEX, pieces: 2 });
      if (/^media\/\w+\/pieces\/\d+$/.test(at)) return send(204, undefined);
      if (at === `media/${HEX}/finish`) return send(200, { mediaId: HEX });
      if (at === `media/${HEX}`) {
        const range = req.headers.range;
        res.writeHead(range ? 206 : 200, {
          'content-type': 'video/mp4',
          'accept-ranges': 'bytes',
          ...(range ? { 'content-range': 'bytes 0-4/9' } : {}),
        });
        return res.end(range ? 'video' : 'video-all');
      }
      if (at.endsWith('/comments'))
        return send(200, {
          items: [{ commentId: HEX, userId: 'demo-secret-id', name: 'Demo Member', text: 'Nice', at: AT }],
          next: null,
        });
      if (at.startsWith('comments/')) return send(204, undefined);
      if (!at && req.method === 'GET')
        return send(200, { items: [], total: 0, pages: 1, counts: { all: 0 } });
      return send(200, { postId: HEX, state: json.when === 'draft' ? 'draft' : 'published' });
    }
    if (/^news(\/|$)/.test(p) && !ctl.old) {
      const at = p.replace(/^news\/?/, '').split('?')[0]!;
      if (!at || at.startsWith('sources')) return send(200, { on: true, sources: [] });
      if (at === 'try') return send(200, { n: 1, dated: 1, items: [] });
      if (at === 'own/pictures') return send(200, { id: HEX });
      if (at === `own/pictures/${HEX}`) {
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end('png');
      }
      if (at === 'stories') return send(200, []);
      if (at === 'own' && req.method === 'GET') return send(200, { items: [], total: 0, counts: { all: 0 } });
      if (at.startsWith('own'))
        return send(200, { id: HEX, state: json.when === 'draft' ? 'draft' : 'published' });
      return send(200, { ok: true });
    }
    if (/^legal(\/|$)/.test(p) && !ctl.old) {
      const texts = json?.texts ?? {};
      if (p === 'legal/versions/1') return send(200, { version: 1, publishedAt: null, texts });
      if (json?.rev === 9)
        return send(409, { error: { code: 'CONFLICT', message: 'Somebody else changed it' } });
      const draft =
        req.method === 'PUT'
          ? { rev: json.rev + 1, texts, savedAt: '2027-01-01T00:00:00.000Z', savedBy: 'x' }
          : null;
      const live = { version: p === 'legal/publish' ? 2 : 1, publishedAt: null, texts };
      return send(200, { live, draft, versions: [] });
    }
    if (/^ready-lines(\/|$)/.test(p) && !ctl.old) {
      if (p === 'ready-lines' && req.method === 'GET') return send(200, { groups: [], lines: [], max: 1000 });
      if (req.method === 'DELETE') return send(200, { ok: true });
      return send(200, { id: p.split('/')[1] ?? 'new-1', on: true, ...json });
    }
    if (p === 'jobs/settings' && !ctl.old) {
      if (req.method === 'PATCH') Object.assign(jobSettings, json);
      return send(200, jobSettings);
    }
    if (p.startsWith('jobs?') && !ctl.old)
      return send(200, {
        items: [job],
        total: 1,
        counts: { open: 1, review: 0, closed: 0, removed: 0, reported: 0 },
      });
    if (p.startsWith('jobs/companies?')) return send(200, { items: [jobCompany], total: 1 });
    if (p === `jobs/companies/${jobCompany.companyId}/verify`) {
      jobCompany.verified = json.on;
      return send(204, undefined);
    }
    if ((m = /^jobs\/([\w-]+)\/(remove|restore|release|feature)$/.exec(p))) {
      if (m[1] !== job.jobId) return no(404, 'Job');
      if (m[2] === 'feature') job.featured = json.on;
      else job.status = m[2] === 'remove' ? 'removed' : 'open';
      return send(204, undefined);
    }
    if (/^security(\/|\?|$)/.test(p)) {
      if (ctl.old) return no(404, `Cannot ${req.method} ${req.url}`);
      const at = p.slice(9);
      if (!at && req.method === 'PATCH') Object.assign(security.policy, json);
      if (!at) return send(200, security);
      if (at === 'websites') {
        const list = json.action === 'trust' ? 'trustedDomains' : 'blockedDomains';
        if (json.action !== 'forget') security.policy[list].push(json.website);
        return send(200, security);
      }
      if (at.startsWith('links?')) return send(200, { items: [linkRecord], next: null, total: 1 });
      if (!at.startsWith(`links/${linkRecord.id}`)) return no(404, 'Incident');
      return send(200, {
        ...linkRecord,
        address: at.endsWith('decision') ? null : 'https://new-scam.example/win?mail=demo@example.invalid',
      });
    }
    if (p === 'verifications') return send(200, { items: [check] });
    if (p === `verifications/${encodeURIComponent(check.id)}`) {
      Object.assign(check, {
        state: json.verified ? 'verified' : 'refused',
        decidedAt: check.askedAt,
        decidedBy: `madp:${String(req.headers['x-madp-actor'])}`,
        answer: json.note ?? null,
      });
      return send(200, { ok: true });
    }
    if (p === 'knocks/answers') {
      for (const a of json.answers)
        ctl.door = ctl.door.filter((k) => k.panel !== a.panel || k.externalUserId !== a.externalUserId);
      return send(200, { answered: json.answers.length });
    }
    if (p === 'people' && ctl.slow > 0) {
      ctl.slow--;
      return no(500, 'Busy');
    }
    if (p === 'counts') {
      const byState: Record<string, number> = {
        listed: 0,
        waiting: 0,
        left: 0,
        teen: 0,
        guardian: 0,
        suspended: 0,
        off: 0,
      };
      for (const x of people.values()) byState[stateOf(x)]!++;
      return send(200, { people: people.size, byState, matched: 0, accountsByPanel: {} });
    }
    if ((m = /^panels\/([a-z0-9-]+)$/.exec(p))) {
      panels.set(m[1]!, json);
      return send(200, json);
    }
    if ((m = /^panels\/([a-z0-9-]+)\/key$/.exec(p))) {
      if (!panels.has(m[1]!)) return no(404, 'Panel');
      const key = `spk_${m[1]}_${keys.size}_${'k'.repeat(30)}`;
      keys.set(m[1]!, key);
      return send(200, { key });
    }
    if (p === 'people') {
      const outcomes = (json.people as Person[]).map((x) => {
        const bad = ctl.fail.has(x.personId)
          ? 'Not today'
          : x.accounts.some((a) => !panels.has(a.panel))
            ? 'Unknown panel'
            : null;
        if (bad) return { personId: x.personId, result: 'failed', state: null, movedFrom: [], error: bad };
        const had = people.get(x.personId);
        const result = !had ? 'created' : JSON.stringify(had) === JSON.stringify(x) ? 'unchanged' : 'updated';
        if (!json.dryRun) people.set(x.personId, x);
        return { personId: x.personId, result, state: stateOf(x), movedFrom: [], error: null };
      });
      return send(200, { dryRun: Boolean(json.dryRun), outcomes });
    }
    if ((m = /^people\/([^/]+)\/(suspend|restore)$/.exec(p)))
      return people.has(m[1]!)
        ? send(200, { state: m[2] === 'suspend' ? 'suspended' : 'waiting' })
        : no(404, 'Person not found');
    if (p.startsWith('reports?'))
      return send(200, {
        counts: { open: 1, actioned: 0, dismissed: 0 },
        reports: [
          {
            reportId: 'demo-report-1',
            targetType: 'status',
            reason: 'inappropriate',
            snapshot: 'Demo words',
            subjectPersonId: 'demo-person',
            automatic: true,
            removedBefore: 2,
            media: { url: `${ctl.mediaAt}/v1/files/t1/a-1?exp=99&sig=ab_c`, mimeType: 'image/png' },
            resolution: null,
          },
        ],
      });
    if (/^reports\/[\w-]+\/action$/.test(p)) return send(200, { ok: true });
    if (p === 'analytics')
      return send(200, {
        days: [],
        totals: {},
        activity: { all: { accounts: 3, day: 1, week: 2, month: 3 } },
      });
    if (p.startsWith('grievances?')) {
      const asked = new URL(p, 'http://x').searchParams.get('panels')!.split(',');
      const items = grievances.filter((g) => asked.includes(g.panel));
      return send(200, {
        items,
        total: items.length,
        page: 1,
        limit: 30,
        counts: { open: items.length, overdue: 0, resolved: 0 },
      });
    }
    if ((m = /^grievances\/([\w-]+)(\/answers)?$/.exec(p))) {
      const g = grievances.find((x) => x.ticket === m![1]);
      if (!g) return no(404, 'Complaint not found');
      if (m[2]) {
        g.state = json.resolve ? 'resolved' : 'acknowledged';
        g.replies.push({ text: json.text, at: AT, by: String(req.headers['x-madp-actor']) });
      }
      return send(200, g);
    }
    if (p.startsWith('support?')) {
      const asked = new URL(p, 'http://x').searchParams.get('panels')!.split(',');
      const items = support.filter((c) => asked.includes(c.panel));
      return send(200, {
        items,
        total: items.length,
        page: 1,
        limit: 30,
        counts: { waiting: 1, late: 1, open: 1, closed: 0 },
      });
    }
    if (
      (m = /^support\/([^/?]+)(\/messages(?:\/\w+\/(?:reaction|vote))?|\/files(?:\/[\w-]+|\?name=.*))?$/.exec(
        p,
      ))
    ) {
      const chat = support.find((c) => c.chatId === decodeURIComponent(m![1]!));
      if (!chat) return no(404, 'Chat not found');
      if (m[2]?.startsWith('/files?'))
        return send(200, { fileId: '0123456789', name: 'demo.txt', size: 4, mimeType: 'text/plain' });
      if (m[2]?.startsWith('/files')) {
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-disposition': `inline; filename*=UTF-8''my%20screen.png`,
        });
        return res.end('png');
      }
      if (req.method === 'PATCH') {
        // as SampConnect keeps it
        if (json.assignedTo !== undefined) chat.assignedTo = json.assignedTo && `madp:${json.assignedTo}`;
        return send(200, json);
      }
      if (m[2]) return send(200, { messageId: 'x' });
      return send(200, {
        ...chat,
        before: null,
        seenAt: null,
        messages: [
          { messageId: '1', from: 'member', by: null, text: 'Where are my points?', file: null, at: AT },
          { messageId: '2', from: 'team', by: ctl.answeredBy, text: 'Today.', file: null, at: AT },
        ],
      });
    }
    if (p === 'support-broadcasts/audience')
      return send(200, {
        total: 2 * json.panels.length,
        panels: Object.fromEntries(json.panels.map((x: string) => [x, 2])),
      });
    if (p.startsWith('support-broadcasts/files?'))
      return send(200, { fileId: 'demo-file-1', name: 'demo.png', size: 4, mimeType: 'image/png' });
    if (p === 'support-broadcasts') {
      const b = {
        broadcastId: `demo-broadcast-${broadcasts.length + 1}`,
        panels: json.panels,
        text: json.text,
        file: null,
        link: json.link ?? null,
        status: 'sending',
        total: 2 * json.panels.length,
        reached: 0,
        by: `madp:${req.headers['x-madp-actor']}`,
        at: AT,
        finishedAt: null,
        withdrawnAt: null,
      };
      broadcasts.push(b);
      return send(200, b);
    }
    if (p.startsWith('support-broadcasts?'))
      return send(200, { items: broadcasts, total: broadcasts.length, page: 1, limit: 20 });
    if ((m = /^support-broadcasts\/([\w-]+)(\/take-back)?$/.exec(p))) {
      const b = broadcasts.find((x) => x.broadcastId === m![1]);
      if (!b) return no(404, 'Not found');
      if (m[2]) b.status = 'withdrawing';
      return send(200, b);
    }
    return no(404, 'Not found');
  });
  return { server, people, panels, keys, settings, calls, ctl, options };
}

/** The panels' side of contract 1.22.0. */
function fakePanels() {
  const saved: Record<string, Record<string, unknown> & { access?: SentAccess }> = {};
  const answers: Record<string, Record<string, string | null>[]> = { t2o: [], mfr: [], mho: [] };
  const ctl = { contract: false };
  let puts = 0;
  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${PANEL_TOKEN}`)
      return send(401, { status: 'error', code: 'admin_auth' });
    const origin = String(req.headers['x-madp-origin']);
    const brand = /healthopinions/.test(origin) ? 'mho' : /frequent/.test(origin) ? 'mfr' : 't2o';
    const url = new URL(req.url!, 'http://x');
    if (url.pathname.endsWith('/connect/settings')) {
      if (req.method === 'PUT') {
        saved[brand] = JSON.parse(raw.toString());
        puts++;
      }
      return send(200, { status: 'success', data: saved[brand] ?? {} });
    }
    if (url.pathname === '/api/v1/contract') {
      if (!ctl.contract) return send(404, { status: 'error', message: 'Not found' });
      const capabilities = [...CORE_CAPABILITIES, ...SHARED_BACKEND_CAPABILITIES, 'admin.connect'];
      return send(200, {
        status: 'success',
        data: {
          contract: 'madp-panel-api',
          version: PANEL_CONTRACT_VERSION,
          implementation: { name: 'demo-panel', version: 'demo' },
          brands: [{ origin: 'www.myhealthopinions.com' }],
          capabilities: [...new Set(capabilities)],
        },
      });
    }
    const since = url.searchParams.get('since');
    const items = answers[brand]!.filter((x) => !since || x.changedAt! >= since);
    return send(200, { status: 'success', data: { total: items.length, page: 1, pageSize: 500, items } });
  });
  return { server, saved, answers, ctl, puts: () => puts };
}

describe('names and ages', () => {
  it('never shows contact data as a name', () => {
    expect(connectName('Asha', 'Devi', 'initial')).toBe('Asha D.');
    expect(connectName('Asha', 'Devi', 'full')).toBe('Asha Devi');
    expect(connectName('asha@example.invalid', 'Devi', 'full')).toBe('Devi');
    expect(connectName('Asha', '9876543210', 'full')).toBe('Asha');
    expect(connectName(null, null, 'full')).toBe('Member');
  });
  it('counts full years, and stays careful with only a birth year', () => {
    const now = new Date('2026-12-28T00:00:00Z');
    expect(ageOn('2008-12-28', null, now)).toEqual([18, 18]);
    expect(ageOn('2008-12-29', null, now)).toEqual([17, 17]);
    expect(ageOn(null, 2008, now)).toEqual([17, 18]);
    expect(ageOn(null, null, now)).toBeNull();
  });
});

describe('Connect, run from MADP', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let sc: ReturnType<typeof fakeConnect>;
  let panels: ReturnType<typeof fakePanels>;
  let base: string;
  let sql: pg.Client;
  let connect: Connect;
  const tok: Record<string, string> = {};
  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
    who = 'super',
  ) => {
    const r = request(t.server)[method](`/api/v1/connect${path}`).set('authorization', `Bearer ${tok[who]}`);
    return body ? r.send(body) : r;
  };
  const panelBody = (more: object = {}) => ({
    enabled: true,
    listing: 'notice',
    origins: ['https://www.example.invalid'],
    notice: NOTICE,
    privacyPageUpdated: true,
    reason: REASON,
    ...more,
  });
  /** Saves and applies, and waits until the accounts followed. Panels stay as they are. */
  const setAccess = async (more: Partial<ConnectAccess>) => {
    const v = (await call('get', '/access').expect(200)).body as ConnectAccessView;
    const access = { ...CONNECT_ACCESS_DEFAULT, panelsOff: v.live.panelsOff, ...more };
    const teens = Boolean(more.teensOn?.length);
    await call('put', '/access/draft', { access, version: v.version }).expect(200);
    const now = (await call('get', '/access').expect(200)).body as ConnectAccessView;
    if (now.draft)
      await call('post', '/access/apply', { version: now.version, reason: REASON, teens }).expect(200);
    await connect.enforcing;
  };
  const run = async (kind: 'dry_run' | 'provision') => {
    const { done, id } = await connect.start(kind, '00000000-0000-4000-8000-000000000001');
    await done;
    return (await sql.query('select * from connect_run where id = $1', [id])).rows[0];
  };
  const audit = async (action: string) =>
    (await sql.query('select * from audit_event where action = $1 order by id desc limit 1', [action]))
      .rows[0];
  const account = async (id: string) =>
    (await sql.query('select * from connect_account where person_id = $1', [id])).rows[0];
  const offer = (brand: Brand, on: boolean) =>
    (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> }).contracts.set(brand, {
      source: 'discovered',
      version: on ? PANEL_CONTRACT_VERSION : '1.18.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.connect'] : [])],
    });

  let n = 0;
  /** One made-up person with accounts on these panels. */
  async function person(
    accounts: Partial<Record<Brand, string>>,
    o: {
      category?: string | null;
      minor?: boolean;
      dob?: string;
      active?: boolean;
      first?: string;
      last?: string;
      photo?: string;
      country?: string | null;
    } = {},
  ) {
    const enc = (v: string) => t.app.get(FieldCrypto).encrypt(v);
    const id = (await sql.query(`insert into master_person (data_mode) values ('live') returning id`)).rows[0]
      .id as string;
    for (const [panel, member] of Object.entries(accounts)) {
      await sql.query(
        `insert into source_identity (data_mode, panel, source_member_id, master_person_id, source_category, email_enc, phone_enc, first_name_enc, last_name_enc, date_of_birth_enc, source_active, country, state, city, photo_path_enc, created_at)
         values ('live', $1, $2, $3, 'x', $4, $5, $6, $7, $8, $9, $11, 'IN-MH', 'Pune', $10, now() - interval '1 hour' + $12 * interval '1 millisecond')`,
        [
          panel,
          member,
          id,
          enc(`secret${++n}@example.invalid`),
          enc('+15550001111'),
          enc(o.first ?? 'Asha'),
          enc(o.last ?? 'Devi'),
          enc(o.dob ?? '1990-01-01'),
          o.active ?? true,
          enc(o.photo ?? `/storage/1/images/${member}.webp`),
          o.country === undefined ? 'in' : o.country,
          n, // two accounts made in one millisecond have no first one
        ],
      );
      if (o.category !== null)
        await sql.query(
          `insert into category_membership (data_mode, master_person_id, category, panel, basis, is_minor) values ('live', $1, $2, $3, 'test', $4)`,
          [id, o.category ?? 'consumer', panel, o.minor ?? false],
        );
    }
    return id;
  }

  beforeAll(async () => {
    sc = fakeConnect();
    panels = fakePanels();
    base = await listen(sc.server);
    const p = await listen(panels.server);
    t = await startTestApp({
      ...Object.fromEntries(
        BRANDS.flatMap((b) => [
          [`${b.toUpperCase()}_API_BASE_URL`, p],
          [`${b.toUpperCase()}_API_TOKEN`, PANEL_TOKEN],
        ]),
      ),
      LIVE_SOURCE_APPROVED_PANELS: 't2o,mfr,mho',
    });
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'c.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'c.support@example.invalid')).token;
    tok.manager = (await t.adminToken('panel_manager', 'c.manager@example.invalid')).token;
    tok.mfrOnly = (await t.adminToken('brand_admin', 'c.mfr@example.invalid', ['mfr'])).token;
    connect = t.app.get(Connect);
    for (const b of BRANDS) offer(b, true);
  }, 120_000);
  beforeEach(() => {
    sc.ctl.down = false;
    sc.ctl.fail.clear();
    sc.calls.length = 0;
  });
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    sc.server.close();
    panels.server.close();
  });

  it('starts off, unconnected, and says so', async () => {
    const o = (await call('get', '').expect(200)).body;
    expect(o).toMatchObject({
      auto: false,
      eligible: 0,
      provisioned: 0,
      rules: null,
      connection: { baseUrl: null, keySet: false },
    });
    expect(
      o.panels.map((p: { panel: string; enabled: boolean; listing: string }) => [
        p.panel,
        p.enabled,
        p.listing,
      ]),
    ).toEqual([
      ['t2o', false, 'notice'],
      ['mfr', false, 'notice'],
      ['mho', false, 'join'],
    ]);
    await call('post', '/runs', { kind: 'provision', reason: REASON }).expect(503);
    expect(await connect.tick()).toBeNull();
  });

  it('is run with MADP roles: only a Super Admin manages it, and one brand is not enough', async () => {
    await call('get', '', undefined, 'support').expect(403);
    await call('get', '', undefined, 'mfrOnly').expect(403);
    expect((await call('get', '', undefined, 'manager').expect(200)).body.can).toEqual({
      manage: false,
      moderate: false,
    });
    await call('patch', '/rules', { enabled: true, reason: REASON }, 'manager').expect(403);
    await call('get', '/reports', undefined, 'manager').expect(403);
  });

  it('saves the connection only when SampConnect takes the key, and never shows the key', async () => {
    const body = { baseUrl: base, nameStyle: 'full', reason: REASON };
    await call('put', '/connection', body).expect(400);
    await call('put', '/connection', { ...body, key: 'x'.repeat(40) }).expect(502);
    await call('put', '/connection', { ...body, key: KEY, baseUrl: 'http://example.invalid' }).expect(400);
    const paste = { nameStyle: 'full', reason: REASON };
    await call('put', '/connection', paste).expect(400);
    for (const code of ['scc1_abc', KEY, codeFor(base, 'scp_sampforce_0123456789abcdef0123456789abcdef')])
      await call('put', '/connection', { ...paste, code }).expect(400);
    await call('put', '/connection', { ...body, code: codeFor(base) }).expect(400);
    await call('put', '/connection', { ...paste, code: codeFor(base, `scmadp_${'x'.repeat(40)}`) }).expect(
      502,
    );
    expect((await sql.query('select key_enc from connect_setting')).rows[0]?.key_enc ?? null).toBeNull();
    // The code alone sets up all three panels on both sides, and leaves every one of them off.
    const done = await call('put', '/connection', { ...paste, code: codeFor(base) }).expect(200);
    expect(done.body).toEqual({ panels: { t2o: null, mfr: null, mho: null }, problem: null });
    for (const b of BRANDS) {
      expect(sc.panels.get(b)).toMatchObject({ enabled: false, listing: b === 'mho' ? 'join' : 'notice' });
      expect(panels.saved[b]).toMatchObject({ live: false, url: base, key: sc.keys.get(b) });
    }
    // Saving again makes no second keys.
    const keys = new Map(sc.keys);
    await call('put', '/connection', paste).expect(200);
    expect(sc.keys).toEqual(keys);
    const o = await call('get', '').expect(200);
    expect(o.body.connection).toMatchObject({ baseUrl: base, keySet: true, reachable: true });
    expect(o.text).not.toContain(KEY);
    const { rows } = await sql.query('select key_enc from connect_setting');
    expect(rows[0].key_enc).not.toContain(KEY);
    expect(JSON.stringify(await audit('connect.connection'))).not.toContain(KEY);
  });

  it('switches a panel on only after its privacy page, keeps MHO on Join, and tells the panel', async () => {
    await call('put', '/panels/t2o', panelBody({ privacyPageUpdated: false })).expect(409);
    await call('put', '/panels/mho', panelBody()).expect(400);
    for (const b of BRANDS)
      expect(
        (
          await call('put', `/panels/${b}`, panelBody({ listing: b === 'mho' ? 'join' : 'notice' })).expect(
            200,
          )
        ).body,
      ).toEqual({ problem: null });
    expect(sc.panels.get('mho')).toMatchObject({ enabled: true, listing: 'join' });
    // Connect itself is still off, so the dashboards show nothing yet
    expect(panels.saved.t2o).toMatchObject({
      live: false,
      url: base,
      key: sc.keys.get('t2o'),
      listing: 'notice',
      noticeDays: 14,
    });
    await call('patch', '/rules', { enabled: true, reason: REASON }).expect(200);
    for (const b of BRANDS) expect(panels.saved[b]).toMatchObject({ live: true, key: sc.keys.get(b) });
    expect(panels.saved.mfr!.categories).toContain('b2c');
    expect(await audit('connect.rules')).toMatchObject({
      before: { enabled: false },
      after: { enabled: true },
      reason: REASON,
    });
  });

  it('tells members about new surveys and profiles only once a panel’s own switch is on', async () => {
    const row = async () =>
      ((await call('get', '').expect(200)).body as ConnectOverview).panels.find((p) => p.panel === 'mfr')!;
    await call('put', '/panels/mfr', panelBody()).expect(200);
    expect(panels.saved.mfr).toMatchObject({ news: { adults: false, teens: false } });
    expect(await row()).toMatchObject({ news: { adults: false, teens: false }, newsSupported: true });

    await call('put', '/panels/mfr', panelBody({ news: { adults: true, teens: false } })).expect(200);
    expect(panels.saved.mfr).toMatchObject({ news: { adults: true, teens: false } });
    expect(panels.saved.t2o).not.toMatchObject({ news: { adults: true } });
    const log = await audit('connect.panel');
    expect(JSON.stringify(log)).toContain('newsAdults');
    // saved without it: it stays
    await call('put', '/panels/mfr', panelBody()).expect(200);
    expect(await row()).toMatchObject({ news: { adults: true, teens: false }, problem: null });
    await call('put', '/panels/mfr', panelBody({ news: { adults: 'yes' } })).expect(400);

    // a build from before is told nothing about it, and MADP says why
    const registry = t.app.get(ConnectorRegistry) as unknown as {
      contracts: Map<string, { version: string }>;
    };
    const now = registry.contracts.get('mfr')!;
    registry.contracts.set('mfr', { ...now, version: '1.21.0' });
    const old = await call('put', '/panels/mfr', panelBody()).expect(200);
    expect(JSON.stringify(old.body)).toContain('1.22.0');
    expect(panels.saved.mfr).not.toHaveProperty('news');
    expect(await row()).toMatchObject({ newsSupported: false });
    registry.contracts.set('mfr', now);
    await call('put', '/panels/mfr', panelBody({ news: { adults: false, teens: false } })).expect(200);
    expect(panels.saved.mfr).toMatchObject({ news: { adults: false, teens: false } });
    expect((await row()).problem).toBeNull();
  });

  it('refuses files over 1 MB and anything for teens, and knows nothing of the sections that are gone', async () => {
    await call('patch', '/rules', { maxFileBytes: 1048577, reason: REASON }).expect(400);
    await call('patch', '/rules', { teenSections: ['games'], reason: REASON }).expect(400);
    await call('patch', '/rules', { attachments: true, reason: REASON }).expect(400);
    for (const gone of ['live', 'vibe', 'publish', 'communities'])
      await call('patch', '/rules', { sectionsOff: [gone], reason: REASON }).expect(400);
    // the Learning Hub became two sections; a switch saved before that hides both
    const was = sc.settings.sectionsOff;
    sc.settings.sectionsOff = ['learning-hub', 'games'];
    const split = (await call('get', '').expect(200)).body.rules.sectionsOff;
    expect(split).toEqual(['knowledge-hub', 'discovery-hub', 'games']);
    sc.settings.sectionsOff = was;
    const o = (await call('get', '').expect(200)).body;
    expect(JSON.stringify([o.rules, o.segments])).not.toMatch(/teen|minor/i);
    for (const path of ['/posts?place=publish', '/communities']) await call('get', path).expect(404);
  });

  it('switches single ranking boards, and says so when SampConnect has no rankings yet', async () => {
    const save = (rankingsOff: string[]) => call('patch', '/rules', { rankingsOff, reason: REASON });
    await save(['nothing']).expect(400);
    // a SampConnect from before the rankings: nothing is off, and a switch is not "saved" for nothing
    expect((await call('get', '').expect(200)).body.rules.rankingsOff).toEqual([]);
    expect((await save(['brain']).expect(409)).body.code).toBe('connect_version');
    expect(sc.settings.rankingsOff).toBeUndefined();
    sc.settings.rankingsOff = [];
    expect((await save(['brain', 'country']).expect(200)).body.rules.rankingsOff).toEqual([
      'brain',
      'country',
    ]);
    expect(sc.settings.rankingsOff).toEqual(['brain', 'country']);
    expect(await audit('connect.rules')).toMatchObject({
      before: { rankingsOff: [] },
      after: { rankingsOff: ['brain', 'country'] },
    });
    await call('patch', '/rules', { sectionsOff: ['rankings'], reason: REASON }).expect(200);
    await call('patch', '/rules', { sectionsOff: [], rankingsOff: [], reason: REASON }).expect(200);
  });

  it('sets what members hear, and says so when SampConnect is older', async () => {
    const seen = async () => (await call('get', '/notifications').expect(200)).body;
    const { rules, supported } = await seen();
    expect(supported).toBe(false);
    expect(rules).toMatchObject({
      softPerDay: 6,
      kinds: {
        games: { on: true, sound: true, perDay: null },
        community_posts: { on: true, sound: true, perDay: 3 },
        activity: { on: true, sound: false, perDay: null },
      },
    });
    const save = (over: object, who?: string) =>
      call('put', '/notifications', { ...rules, reason: REASON, ...over }, who as never);
    expect((await save({ softPerDay: 4 }).expect(409)).body.code).toBe('connect_version');
    expect(sc.settings.notifications).toBeUndefined();

    sc.settings.notifications = { softPerDay: 6, kinds: {} };
    const kinds = { ...rules.kinds, jobs: { on: false, sound: true, perDay: null } };
    await save({ softPerDay: 4, kinds }).expect(200);
    expect(sc.settings.notifications).toEqual({ softPerDay: 4, kinds });
    expect(await seen()).toEqual({ supported: true, rules: { softPerDay: 4, kinds } });
    expect(await audit('connect.notifications')).toMatchObject({
      before: { softPerDay: 6 },
      after: { softPerDay: 4, kinds: { jobs: { on: false } } },
      reason: REASON,
    });
    // Support, safety and messages have no switch, a limit has an end, and a reason is needed.
    const on = { on: false, sound: false, perDay: null };
    await save({ kinds: { ...kinds, support: on } }).expect(400);
    await save({ softPerDay: 21 }).expect(400);
    await save({ reason: '' }).expect(400);
    await save({}, 'manager').expect(403);
    delete sc.settings.notifications;
  });

  it('saves the game sections and boards without touching the other rules', async () => {
    await call('patch', '/rules', { sectionsOff: ['jobs', 'games'], reason: REASON }).expect(200);
    const save = (body: object) => call('put', '/games', { reason: REASON, ...body });
    await save({ sectionsOff: ['jobs'] }).expect(400);
    await save({ sectionsOff: [], enabled: false }).expect(400);
    await save({ sectionsOff: ['brain-arena'], rankingsOff: ['daily'] }).expect(200);
    expect((await call('get', '').expect(200)).body.rules).toMatchObject({
      enabled: true,
      sectionsOff: ['jobs', 'brain-arena'],
      rankingsOff: ['daily'],
    });
    expect(await audit('connect.rules')).toMatchObject({
      before: { sectionsOff: ['jobs', 'games'] },
      after: { sectionsOff: ['jobs', 'brain-arena'] },
      reason: REASON,
    });
    await call('patch', '/rules', { sectionsOff: [], rankingsOff: [], reason: REASON }).expect(200);
  });

  it('LIVE NOW: only its own switch and rules, and not on a SampConnect that has none', async () => {
    await call('patch', '/rules', { sectionsOff: ['jobs'], reason: REASON }).expect(200);
    const body = { on: true, visibility: 'everyone', awayMinutes: 30, requestsPerHour: 15, reason: REASON };
    const save = (b: object = {}) => call('put', '/live-now', { ...body, ...b });
    // a SampConnect from before it: nothing is "saved" for nothing
    expect((await call('get', '').expect(200)).body.live).toBeNull();
    expect((await save().expect(409)).body.code).toBe('connect_version');
    Object.assign(sc.settings, { liveVisibility: 'everyone', liveAwayMinutes: 30, requestsPerHour: 15 });
    for (const bad of [
      { visibility: 'nobody' },
      { awayMinutes: 4 },
      { requestsPerHour: 41 },
      { enabled: false },
      { reason: '' },
    ])
      await save(bad).expect(400);
    await save({ on: false, visibility: 'connections', awayMinutes: 10, requestsPerHour: 5 }).expect(200);
    const o = (await call('get', '').expect(200)).body;
    expect(o.live).toEqual({ visibility: 'connections', awayMinutes: 10, requestsPerHour: 5 });
    expect(o.rules).toMatchObject({ enabled: true, sectionsOff: ['jobs', 'live-now'] });
    expect(await audit('connect.live')).toMatchObject({
      before: { on: true, visibility: 'everyone', awayMinutes: 30, requestsPerHour: 15 },
      after: { on: false, visibility: 'connections', awayMinutes: 10, requestsPerHour: 5 },
      reason: REASON,
    });
    await save().expect(200);
    expect(sc.settings.sectionsOff).toEqual(['jobs']);
    await call('patch', '/rules', { sectionsOff: [], reason: REASON }).expect(200);
  });

  let multi: string;
  let teen: string;
  let patient: string;
  it('counts first and writes nothing, then makes one account per person', async () => {
    multi = await person({ t2o: 'u1', mfr: 'u2', mho: 'u3' });
    patient = await person({ mho: 'u4' }, { category: 'patient' });
    teen = await person({ mfr: 'u5' }, { category: 'teen', minor: true, dob: '2011-05-05' });
    const closed = await person({ t2o: 'u6' }, { active: false });
    const untyped = await person({ t2o: 'u7' }, { category: null });
    const child = await person({ t2o: 'u8' }, { dob: '2020-01-01' });

    expect(await run('dry_run')).toMatchObject({
      status: 'succeeded',
      counts: { total: 3, created: 2, failed: 0, held: 1 },
    });
    expect(sc.people.size).toBe(0);
    expect((await sql.query('select count(*)::int n from connect_account')).rows[0].n).toBe(0);

    expect(await run('provision')).toMatchObject({
      status: 'succeeded',
      counts: { created: 2, failed: 0, held: 1 },
    });
    expect([...sc.people.keys()].sort()).toEqual([multi, patient].sort());
    // only the panel account that was made first opens it
    expect(sc.people.get(multi)!.accounts).toEqual([{ panel: 't2o', externalUserId: 'u1' }]);
    expect(await account(closed)).toBeUndefined();
    expect((await account(untyped)).problem).toMatch(/whether they are an adult/);
    // teens are off at the start: nothing is sent and nothing is noted
    expect(await account(teen)).toBeUndefined();
    expect(await account(child)).toBeUndefined();
    // again: nobody twice
    expect(await run('provision')).toMatchObject({ counts: { created: 0, updated: 0, unchanged: 2 } });
    const o = (await call('get', '').expect(200)).body;
    expect(o).toMatchObject({ provisioned: 2, matched: 1, held: 1, failed: 0, dataMode: 'live' });
    expect(o.panels.map((p: { people: number }) => p.people)).toEqual([1, 0, 1]);
  });

  it('sends the name, photo, city and country of the panel profile, and no more', () => {
    const sent =
      JSON.stringify(sc.people.get(patient)) +
      JSON.stringify([...sc.people.values()].map(({ personId: _, ...p }) => p));
    expect(sent).not.toMatch(/@|\+1555|patient|teen_|1990|2011|IN-MH/);
    expect(sc.people.get(patient)).toMatchObject({
      displayName: 'Asha Devi',
      place: { country: 'IN', city: 'Pune' },
      photo: { path: expect.stringMatching(/^\/storage\/1\/images\/\w+\.webp$/) },
    });
    expect(sc.people.get(patient)!.groups[0]).toMatch(/^g\d+$/);
  });

  it('picks new members and their answers up by itself, and carries only what changed', async () => {
    await call('put', '/auto', { on: true, reason: REASON }).expect(200);
    const fresh = await person({ mfr: 'u20' });
    const at = '2026-12-28T10:00:00.000Z';
    const none = {
      noticeAt: null,
      optedOutAt: null,
      guardianConsentAt: null,
      guardianDeclinedAt: null,
      changedAt: at,
    };
    panels.answers.mfr = [
      { id: 'u5', ...none, guardianConsentAt: at },
      { id: 'u2', ...none, noticeAt: at },
    ];
    panels.answers.t2o = [{ id: 'u1', ...none, optedOutAt: at }];
    expect(await connect.tick()).toMatchObject({ created: 1, updated: 1, unchanged: 1 });
    expect(sc.people.has(fresh)).toBe(true);
    expect(sc.people.get(multi)).toMatchObject({ noticeAt: at, optedOutAt: at });
    // a parent's yes from before opens nothing while teens are off
    expect(sc.people.has(teen)).toBe(false);
    sc.calls.length = 0;
    expect(await connect.tick()).toMatchObject({ created: 0, updated: 0 });
    expect(sc.calls.filter((c) => c.path.endsWith('/people'))).toEqual([]);
  });

  it('makes the account at once for a member who stands at the door, and says why it makes none', async () => {
    const early = await person({ t2o: 'd50' });
    await person({ t2o: 'd51' }, { dob: '2020-01-01' });
    await person({ t2o: 'd52' }, { active: false });
    const knock = (externalUserId: string) => ({
      panel: 't2o',
      externalUserId,
      state: 'missing',
      at: new Date().toISOString(),
    });
    sc.ctl.door = ['d50', 'd51', 'd52', 'd53'].map(knock);
    expect((await call('get', '').expect(200)).body.atDoor).toBe(4);
    sc.calls.length = 0;
    expect(await connect.answerDoor()).toMatchObject({ made: 1, refused: 2, unknown: 1 });
    expect(sc.people.has(early)).toBe(true);
    // nobody else is sent for it
    expect(
      sc.calls
        .filter((c) => c.path.endsWith('/people'))
        .flatMap((c) => (c.body as { people: Person[] }).people.map((p) => p.personId)),
    ).toEqual([early]);
    expect(sc.calls.find((c) => c.path.endsWith('/knocks/answers'))?.body).toEqual({
      answers: [
        { panel: 't2o', externalUserId: 'd51', reason: 'left_out' },
        { panel: 't2o', externalUserId: 'd52', reason: 'left_out' },
      ],
    });
    // the next full round has nothing left to do for them
    sc.ctl.door = [];
    expect(await connect.tick()).toMatchObject({ created: 0 });
  });

  it('leaves the door alone while automatic accounts are off, or SampConnect is an older build', async () => {
    sc.ctl.door = [{ panel: 't2o', externalUserId: 'u1', state: 'missing', at: '' }];
    await call('put', '/auto', { on: false, reason: REASON }).expect(200);
    expect(await connect.answerDoor()).toBeNull();
    await call('put', '/auto', { on: true, reason: REASON }).expect(200);
    sc.ctl.old = true;
    expect(await connect.answerDoor()).toBeNull();
    sc.ctl.old = false;
    // not asked again right away
    expect(await connect.answerDoor()).toBeNull();
    expect(await connect.answerDoor(Date.now() + 11 * 60_000)).toMatchObject({ refused: 0 });
    sc.ctl.door = [];
  });

  it('goes on with the other people when one batch gets no answer', async () => {
    const many = [];
    for (let i = 0; i < 120; i++) many.push(await person({ mfr: `many${i}` }));
    sc.ctl.slow = 1;
    await expect(connect.tick()).rejects.toThrow();
    const there = many.filter((id) => sc.people.has(id)).length;
    expect(there).toBeGreaterThan(0);
    expect(there).toBeLessThan(120);
    await connect.tick();
    expect(many.every((id) => sc.people.has(id))).toBe(true);
    for (const id of many) sc.people.delete(id);
    await sql.query(`delete from connect_account where person_id = any($1)`, [many]);
    await sql.query(`delete from source_identity where master_person_id = any($1)`, [many]);
  });

  it('keeps a failure with its reason, tries again later, and at once when an admin asks', async () => {
    const bad = await person({ t2o: 'u30' });
    sc.ctl.fail.add(bad);
    expect(await connect.tick()).toMatchObject({ failed: 1 });
    expect(await account(bad)).toMatchObject({ sync: 'failed', problem: 'Not today', attempts: 1 });
    sc.ctl.fail.clear();
    expect(await connect.tick()).toMatchObject({ created: 0 }); // not its turn yet
    expect((await call('get', '/people?show=failed').expect(200)).body).toMatchObject({
      total: 1,
      items: [{ personId: bad }],
    });
    expect((await call('post', '/retry', { reason: REASON }).expect(202)).body.failed).toBe(1);
    await expect.poll(async () => (await account(bad)).sync).toBe('done');
    await expect
      .poll(async () => (await sql.query(`select 1 from connect_run where status = 'running'`)).rowCount)
      .toBe(0);
  });

  it('says when SampConnect is down and catches up afterwards', async () => {
    const late = await person({ t2o: 'u40' });
    sc.ctl.down = true;
    expect(await run('provision')).toMatchObject({ status: 'failed' });
    expect((await call('get', '').expect(200)).body.connection).toMatchObject({
      reachable: false,
      problem: 'Down',
    });
    sc.ctl.down = false;
    await connect.tick();
    expect(sc.people.has(late)).toBe(true);
  });

  it('carries a merged person over and closes who left', async () => {
    const a = await person({ t2o: 'u50' });
    const b = await person({ mfr: 'u51' });
    await connect.tick();
    const { rows } = await sql.query(
      `update source_identity set master_person_id = $1 where master_person_id = $2 returning id`,
      [a, b],
    );
    await sql.query(`update category_membership set master_person_id = $1 where master_person_id = $2`, [
      a,
      b,
    ]);
    await sql.query(`update master_person set status = 'merged' where id = $1`, [b]);
    await sql.query(
      `insert into identity_link_event (data_mode, action, source_identity_id, from_person_id, to_person_id) values ('live', 'merge', $1, $2, $3)`,
      [rows[0].id, b, a],
    );
    await connect.tick();
    expect(sc.people.get(a)).toMatchObject({ mergedFrom: [b], active: true });
    expect(sc.people.get(a)!.accounts).toEqual([{ panel: 't2o', externalUserId: 'u50' }]);
    expect(await account(b)).toMatchObject({ active: false, state: 'off' });

    await sql.query(`update source_identity set source_active = false where master_person_id = $1`, [a]);
    await connect.tick();
    expect(sc.people.get(a)!.active).toBe(false);
  });

  it('takes a segment out, hides sections for it, and closes a whole panel', async () => {
    const list = (await call('get', '').expect(200)).body.segments as { key: string }[];
    expect(list.map((s) => s.key)).toEqual(expect.arrayContaining(['consumer', 'patient']));
    expect(list.map((s) => s.key)).not.toContain('teen');
    await setAccess({ segmentsOff: ['patient'] });
    await call('put', '/segments/consumer', {
      sectionsOff: ['insights'],
      reason: REASON,
    }).expect(200);
    expect(Object.values(sc.settings.sectionsOffFor as object)).toEqual([['insights']]);
    await connect.tick();
    expect(sc.people.get(patient)!.active).toBe(false);
    await call('put', '/panels/mfr', panelBody({ enabled: false })).expect(200);
    expect(panels.saved.mfr).toMatchObject({ live: false });
    await connect.tick();
    expect(sc.people.get(multi)!.accounts.map((a) => a.panel)).toEqual(['t2o']);
    await call('put', '/panels/mfr', panelBody()).expect(200);
    await setAccess({});
    expect(sc.people.get(patient)!.active).toBe(true);
    expect(sc.people.get(multi)!.accounts).toHaveLength(1);
  });

  it('closes the account of a teen from before, and starts afresh with 18', async () => {
    const was = await person({ t2o: 'grown1' }, { dob: '2008-06-01' });
    const from = (at: string) =>
      sql.query(
        `insert into connect_answer (data_mode, panel, member_id, notice_at, changed_at) values ('live', 't2o', 'grown1', $1, now())
         on conflict (data_mode, panel, member_id) do update set notice_at = excluded.notice_at`,
        [at],
      );
    await from('2026-05-01T00:00:00Z'); // seen at 17, with an older build
    await connect.tick();
    expect(sc.people.get(was)).toMatchObject({ audience: 'adult', noticeAt: null });
    await from('2026-07-01T00:00:00Z');
    await connect.tick();
    expect(sc.people.get(was)!.noticeAt).toBe('2026-07-01T00:00:00.000Z');
    // it turns out they are a teen: closed, not deleted, and gone from the screens
    await sql.query(`update category_membership set is_minor = true where master_person_id = $1`, [was]);
    await connect.tick();
    expect(sc.people.get(was)).toMatchObject({ active: false, audience: 'teen', place: null, photo: null });
    const seen = await call('get', `/people?q=grown1`).expect(200);
    expect(seen.body.items).toEqual([]);
  });

  describe('who may use it', () => {
    const view = async () => (await call('get', '/access').expect(200)).body as ConnectAccessView;
    let cn: string;
    let us: string;
    let hcp: string;
    it('counts first, changes nothing until it is applied, and then closes and hides at once', async () => {
      cn = await person({ t2o: 'cn1' }, { country: 'cn' });
      us = await person({ t2o: 'us1' }, { country: 'us' });
      hcp = await person({ mho: 'hcp1' }, { country: 'us', category: 'healthcare_professional' });
      await connect.tick();
      // the counts are kept for a minute; the tests before this one looked at them too
      (t.app.get(ConnectAccessControl) as unknown as { population: null }).population = null;
      const v = await view();
      expect(v).toMatchObject({
        open: true,
        draft: null,
        live: { countriesOff: [], noCountry: true, rules: [] },
      });
      expect(v.segments).toContainEqual(expect.objectContaining({ key: 'teen', minors: true }));
      expect(v.counts.live.teens.people).toBeGreaterThan(1);
      expect(v.counts.live.teens.open).toBe(0);
      const access = { ...v.live, countriesOff: ['CN'] };
      await call('put', '/access/draft', { access, version: v.version }).expect(200);
      const d = await view();
      expect(d.draft).toEqual(access);
      expect(d.counts.draft!.total.open).toBe(d.counts.live.total.open - 1);
      expect(d.counts.draft!.countries.CN).toEqual({ people: 1, open: 0 });
      await connect.tick();
      expect(sc.people.get(cn)!.active).toBe(true);
      // somebody who still has the old page open can't overwrite it
      await call('put', '/access/draft', { access: v.live, version: v.version }).expect(409);
      await call('post', '/access/apply', { version: v.version, reason: REASON }).expect(409);
      await call('post', '/access/apply', { version: d.version, reason: 'no' }).expect(400);
      expect(
        (await call('post', '/access/apply', { version: d.version, reason: REASON }).expect(200)).body,
      ).toEqual({
        problem: null,
      });
      expect(panels.saved.t2o!.access).toMatchObject({
        types: expect.arrayContaining(['b2c']),
        countriesOff: ['CN'],
      });
      expect(JSON.stringify(panels.saved.t2o!.access)).not.toMatch(/minor/);
      await connect.enforcing;
      expect(sc.people.get(cn)).toMatchObject({ active: false, accounts: [{ externalUserId: 'cn1' }] });
      expect(sc.people.get(us)!.active).toBe(true);
      expect((await view()).draft).toBeNull();
      expect(await audit('connect.access.apply')).toMatchObject({
        reason: REASON,
        after: { countriesOff: 'CN' },
      });
    });

    it('mixes countries, panels and member types; the most exact rule decides', async () => {
      const rule = (id: string, allow: boolean, more: object) => ({
        id,
        allow,
        countries: [],
        panels: [],
        segments: [],
        ...more,
      });
      await setAccess({
        countriesOff: ['CN', 'US'],
        rules: [
          rule('all-hcp', false, { segments: ['healthcare_professional'] }),
          rule('us-b2c', true, { countries: ['US'], segments: ['consumer'] }),
          rule('cn-t2o', false, { countries: ['CN'], panels: ['t2o'] }),
        ],
      });
      expect([cn, us, hcp].map((x) => sc.people.get(x)!.active)).toEqual([false, true, false]);
      expect(panels.saved.t2o!.access!.rules.map((r) => [r.allow, r.countries])).toEqual([
        [false, ['CN']],
        [true, ['US']],
      ]);
      expect(panels.saved.mho!.access!.rules).toEqual([
        { allow: false, countries: [], categories: ['healthcare professional'] },
      ]);
      // a new member is judged by the same rules, without anybody doing anything
      const late = await person({ t2o: 'cn2' }, { country: 'cn' });
      const fine = await person({ t2o: 'us2' }, { country: 'us' });
      await connect.tick();
      expect([sc.people.has(late), sc.people.has(fine)]).toEqual([false, true]);
      const bad = await view();
      const send = (access: object) =>
        call('put', '/access/draft', { access: { ...bad.live, ...access }, version: bad.version });
      await send({ rules: [rule('none1', true, {})] }).expect(400);
      await send({ segmentsOff: ['teen'] }).expect(400);
      await send({ teensOn: ['consumer'] }).expect(400);
      await send({ countriesOff: ['china'] }).expect(400);
    });

    it('keeps single members in or out, alone or as a group, never a teen, and undoes it', async () => {
      const r = await call('post', '/access/members', {
        ids: ['cn1', 'grown1', 'nobody'],
        allow: true,
        group: 'Testers',
        reason: REASON,
      }).expect(200);
      expect(r.body).toMatchObject({ people: 2, unknown: ['nobody'] });
      await call('post', '/access/members', { ids: [us], allow: false, reason: REASON }).expect(200);
      await connect.enforcing;
      expect([cn, us].map((x) => sc.people.get(x)!.active)).toEqual([true, false]);
      expect(
        [...sc.people.values()].find((p) => p.accounts.some((a) => a.externalUserId === 'grown1'))!.active,
      ).toBe(false);
      expect(panels.saved.t2o!.access!.members).toEqual({ on: ['cn1', 'grown1'], off: ['us1'] });
      const page = (await call('get', '/access/members').expect(200)).body;
      expect(page).toMatchObject({ total: 3, groups: [{ name: 'Testers', people: 2 }] });
      await call('post', '/access/members/reset', { group: 'Testers', reason: REASON }).expect(200);
      await call('post', '/access/members/reset', { personIds: [us], reason: REASON }).expect(200);
      await call('post', '/access/members/reset', { personIds: [us], reason: REASON }).expect(404);
      await connect.enforcing;
      expect([cn, us].map((x) => sc.people.get(x)!.active)).toEqual([false, true]);
    });

    it('opens for teens only by name and with a confirmation, sends a first name and the parent’s yes, and closes again', async () => {
      const tina = await person(
        { mfr: 'tn1' },
        { country: 'in', category: 'teen', minor: true, dob: '2011-05-05' },
      );
      const pan = await person(
        { mfr: 'tn2' },
        { country: 'es', category: 'teen', minor: true, dob: '2011-05-05' },
      );
      const kid = await person(
        { mfr: 'tn3' },
        { country: 'in', category: 'teen', minor: true, dob: '2020-05-05' },
      );
      const here = () => [tina, pan, kid].map((x) => sc.people.get(x)?.active ?? null);
      const rule = (more: object) => ({
        id: 'rule1',
        allow: true,
        countries: ['IN'],
        panels: [],
        segments: [],
        ...more,
      });
      await setAccess({ rules: [rule({})] }); // for everybody in India: never means teens
      expect(here()).toEqual([null, null, null]);
      expect(panels.saved.mfr).toMatchObject({ guardianMails: false });
      expect(JSON.stringify([panels.saved.mfr!.categories, panels.saved.mfr!.access])).not.toMatch(/minor/);

      const v = await view();
      const access = { ...v.live, rules: [rule({ segments: ['teen'] })] };
      await call('put', '/access/draft', { access, version: v.version }).expect(200);
      const no = await call('post', '/access/apply', { version: v.version + 1, reason: REASON }).expect(409);
      expect(no.body.code).toBe('confirm_teens');
      expect(here()).toEqual([null, null, null]);
      await call('post', '/access/apply', { version: v.version + 1, reason: REASON, teens: true }).expect(
        200,
      );
      await connect.enforcing;
      expect(here()).toEqual([true, null, null]);
      expect(await audit('connect.access.apply')).toMatchObject({ metadata: { teensConfirmed: true } });
      const sent = sc.people.get(tina)!;
      expect(sent).toMatchObject({
        audience: 'teen',
        teenAccess: true,
        guardianConsentAt: null,
        place: null,
        photo: null,
      });
      expect(sent.displayName).not.toContain(' ');
      expect(panels.saved.mfr!.access!.rules).toEqual([
        { allow: true, countries: ['IN'], categories: ['b2c-minor', 'minor'] },
      ]);
      expect(panels.saved.mfr!.access!.types).toContain('b2c-minor');
      expect(panels.saved.mfr).toMatchObject({ guardianMails: true });
      expect(panels.saved.mfr!.categories).not.toContain('b2c-minor');
      // the parent said yes on the panel
      const at = '2026-12-29T12:00:00.000Z';
      panels.answers.mfr = [
        {
          id: 'tn1',
          noticeAt: null,
          optedOutAt: null,
          guardianConsentAt: at,
          guardianDeclinedAt: null,
          changedAt: at,
        },
      ];
      await connect.tick();
      expect(sc.people.get(tina)!.guardianConsentAt).toBe(at);

      // who asked, and what the parent said: ids only
      const now = new Date().toISOString();
      const ask = { noticeAt: null, optedOutAt: null, guardianConsentAt: null, guardianDeclinedAt: null };
      panels.answers.mfr = [
        { id: 'demo-w', ...ask, askedAt: now, changedAt: now },
        { id: 'demo-e', ...ask, askedAt: '2026-01-01T00:00:00.000Z', changedAt: now },
        { id: 'demo-n', ...ask, askedAt: at, guardianDeclinedAt: now, changedAt: now },
      ];
      await connect.tick();
      const all = (await call('get', '/access/parents').expect(200)).body;
      expect(all).toMatchObject({ total: 5, counts: { waiting: 1, expired: 1, yes: 2, no: 1 } });
      expect(all.items.find((x: { memberId: string }) => x.memberId === 'tn1')).toEqual({
        panel: 'mfr',
        memberId: 'tn1',
        personId: tina,
        state: 'yes',
        askedAt: null,
        answeredAt: at,
        joinAt: null,
      });
      const only = (await call('get', '/access/parents?state=waiting').expect(200)).body;
      expect(only.items.map((x: { memberId: string }) => x.memberId)).toEqual(['demo-w']);
      expect(only.total).toBe(1);
      await call('get', '/access/parents?state=maybe').expect(400);
      expect(await audit('connect.access.parents')).toBeTruthy();

      await setAccess({ teensOn: ['teen'], countriesOff: ['ES'] });
      expect(here()).toEqual([true, null, null]);
      expect(panels.saved.mfr!.categories).toContain('b2c-minor');
      const kidRow = await account(kid);
      expect(kidRow.problem).toMatch(/Younger than 13/);
      const open = await view();
      expect(open.counts.live.segments.teen!.open).toBe(open.counts.live.teens.open);
      // changing something else asks nothing again
      const w = await view();
      await call('put', '/access/draft', {
        access: { ...w.live, countriesOff: [] },
        version: w.version,
      }).expect(200);
      await call('post', '/access/apply', { version: w.version + 1, reason: REASON }).expect(200);
      await connect.enforcing;
      expect(here()).toEqual([true, true, null]);
      await setAccess({});
      expect(here()).toEqual([false, false, null]);
      expect(sc.people.get(tina)).toMatchObject({ audience: 'teen', teenAccess: false });
    });

    it('closes accounts also while new ones are not made by themselves', async () => {
      await call('put', '/auto', { on: false, reason: REASON }).expect(200);
      const fresh = await person({ t2o: 'us3' }, { country: 'us' });
      await setAccess({ countriesOff: ['US'] });
      expect([sc.people.get(us)!.active, sc.people.has(fresh)]).toEqual([false, false]);
      await setAccess({});
      expect([sc.people.get(us)!.active, sc.people.get(cn)!.active, sc.people.has(fresh)]).toEqual([
        true,
        true,
        false,
      ]);
      await call('put', '/auto', { on: true, reason: REASON }).expect(200);
    });

    it('shows who changed what, and who came from another country', async () => {
      const h = (await call('get', '/access/history').expect(200)).body as ConnectAccessHistory;
      expect(h.items[0]).toMatchObject({
        action: 'applied',
        reason: REASON,
        before: { countriesOff: ['US'] },
        after: { countriesOff: [] },
      });
      expect(h.items.map((x) => x.action)).toEqual(
        expect.arrayContaining(['saved', 'member_open', 'member_closed', 'member_reset']),
      );
      expect((await call('get', '/access/country-checks').expect(200)).body).toMatchObject({
        supported: false,
      });
      sc.ctl.checks = [{ personId: us, profile: 'US', seen: 'IN', at: '2026-12-29T10:00:00.000Z' }];
      expect((await call('get', '/access/country-checks').expect(200)).body).toMatchObject({
        supported: true,
        items: [{ seen: 'IN', accounts: [{ panel: 't2o', memberId: 'us1' }] }],
      });
      sc.ctl.checks = null;
    });

    it('is for those with the right only', async () => {
      const v = await view();
      await call('put', '/access/draft', { access: v.live, version: v.version }, 'support').expect(403);
      await call('post', '/access/members', { ids: ['us1'], allow: true, reason: REASON }, 'support').expect(
        403,
      );
    });
  });

  it('opens SampConnect from the panel account made first, and the next one when that closes', async () => {
    const off = (b: Brand) => panels.saved[b]!.access!.members.off;
    const doorOf = (id: string) => sc.people.get(id)!.accounts.map((a) => `${a.panel}:${a.externalUserId}`);
    const p = await person({ t2o: 'd1', mfr: 'd2', mho: 'd3' });
    const made = (member: string, at: string | null) =>
      sql.query('update source_identity set source_created_at = $2 where source_member_id = $1', [
        member,
        at,
      ]);
    await made('d1', '2026-05-01');
    await made('d2', '2026-01-01');
    await made('d3', '2026-03-01');
    await connect.tick();
    expect(doorOf(p)).toEqual(['mfr:d2']);
    expect(off('t2o')).toContain('d1');
    expect(off('mho')).toContain('d3');
    expect(off('mfr')).not.toContain('d2');

    // nothing changed: the panels are not told again
    const told = panels.puts();
    await connect.tick();
    expect(panels.puts()).toBe(told);

    await sql.query(`update source_identity set source_active = false where source_member_id = 'd2'`);
    await connect.tick();
    expect(doorOf(p)).toEqual(['mho:d3']);
    expect(off('mho')).not.toContain('d3');
    await sql.query(`update source_identity set source_active = true where source_member_id = 'd2'`);
    await connect.tick();
    expect(doorOf(p)).toEqual(['mfr:d2']);

    // the same rule for somebody who may always use it, and in the numbers
    await call('post', '/access/members', { ids: [p], allow: true, reason: REASON }).expect(200);
    await connect.enforcing;
    expect(panels.saved.t2o!.access!.members.on).not.toContain('d1');
    expect(panels.saved.mfr!.access!.members.on).toContain('d2');
    await call('post', '/access/members/reset', { personIds: [p], reason: REASON }).expect(200);
    await connect.enforcing;
  });

  it('lets an admin pick the panel, on the record, and go back', async () => {
    const list = async (q: string) =>
      (await call('get', `/duplicates/panels?${new URLSearchParams({ q })}`).expect(200))
        .body as ConnectDoorPage;
    const row = (await list('d1')).items[0]!;
    expect(row.accounts.map((a) => [a.panel, a.opens, a.exact])).toEqual([
      ['mfr', true, true],
      ['mho', false, true],
      ['t2o', false, true],
    ]);
    expect(row.chosen).toBeNull();
    const pick = (accountId: string | null, who = 'super') =>
      call('post', '/duplicates/panels', { personId: row.personId, accountId, reason: REASON }, who);
    await pick(row.accounts[2]!.id, 'manager').expect(403);
    await pick('00000000-0000-4000-8000-000000000009').expect(404);
    await pick(row.accounts[2]!.id).expect(200);
    await connect.enforcing;
    expect(sc.people.get(row.personId)!.accounts).toEqual([{ panel: 't2o', externalUserId: 'd1' }]);
    expect(panels.saved.mfr!.access!.members.off).toContain('d2');
    expect(panels.saved.t2o!.access!.members.off).not.toContain('d1');
    expect((await list('')).chosen).toBe(1);
    expect((await list('d2')).items[0]!.chosen).toMatchObject({ id: row.accounts[2]!.id, reason: REASON });
    expect(await audit('connect.duplicates.panel')).toMatchObject({
      target_id: row.personId,
      reason: REASON,
      before: { opensFrom: 'first_account' },
      after: { opensFrom: 't2o' },
    });
    // it stays, also when the panel it was picked for is closed for a while
    await sql.query(`update source_identity set source_active = false where source_member_id = 'd1'`);
    await connect.tick();
    expect(sc.people.get(row.personId)!.accounts[0]!.panel).toBe('mfr');
    await sql.query(`update source_identity set source_active = true where source_member_id = 'd1'`);
    await connect.tick();
    expect(sc.people.get(row.personId)!.accounts[0]!.panel).toBe('t2o');
    await pick(null).expect(200);
    await connect.enforcing;
    expect(sc.people.get(row.personId)!.accounts[0]!.panel).toBe('mfr');
  });

  it('sends keys of checked e-mails only, never the e-mail and nothing of a teen', async () => {
    const enc = (v: string) => t.app.get(FieldCrypto).encrypt(v);
    const id = await person({ t2o: 'k1' });
    const set = (state: string) =>
      sql.query(
        `update source_identity set email_enc = $1, email_verification = $2 where source_member_id = 'k1'`,
        [enc('Demo.Member+panel@Gmail.com'), state],
      );
    await set('unverified');
    await connect.tick();
    expect(sc.people.get(id)!.emailKeys).toEqual([]);
    await set('verified');
    await connect.tick();
    expect(sc.people.get(id)!.emailKeys).toEqual([
      createHmac('sha256', 'demo-salt').update('demomember@gmail.com').digest('hex'),
    ]);
    expect(JSON.stringify(sc.people.get(id))).not.toMatch(/gmail|@/i);
  });

  it('shows accounts with one e-mail, makes them one and takes it back', async () => {
    const ids: [string, string] = ['a'.repeat(24), 'b'.repeat(24)];
    const [a, b] = [await person({ t2o: 'w1' }), await person({ mfr: 'w2' })];
    await connect.tick();
    sc.ctl.twin = { ids, persons: [a, b], blocks: ['teen'] };
    const page = (await call('get', '/duplicates').expect(200)).body as ConnectTwinPage;
    expect(page).toMatchObject({ supported: true, total: 1 });
    expect(page.items[0]!.accounts.map((x) => x.panels)).toEqual([['t2o'], ['mfr']]);
    const pair = { a: ids[0], b: ids[1] };
    const look = (await call('get', `/duplicates/preview?${new URLSearchParams(pair)}`).expect(200)).body;
    expect(look).toMatchObject({ blocks: ['teen'], undoDays: 30 });
    expect(look.keepPersonIds).toBeUndefined();

    const join = (who?: string) => call('post', '/duplicates/merges', { ...pair, reason: REASON }, who);
    await join('support').expect(403);
    await join().expect(409);
    expect(sc.ctl.merged).toEqual([]);
    sc.ctl.twin.blocks = [];
    await join().expect(200, { separate: false });
    await connect.enforcing;
    // one person in MADP too, so one panel opens the one account
    const owners = await sql.query(
      `select distinct master_person_id as id from source_identity where source_member_id in ('w1', 'w2')`,
    );
    expect(owners.rows).toEqual([{ id: a }]);
    expect(sc.people.get(a)).toMatchObject({
      accounts: [{ panel: 't2o', externalUserId: 'w1' }],
      mergedFrom: [b],
    });
    expect(panels.saved.mfr!.access!.members.off).toContain('w2');
    expect(await audit('connect.duplicates.merge')).toMatchObject({ reason: REASON });
    expect((await audit('identity.merged')).metadata).toMatchObject({ fromPersonId: b });

    const done = (await call('get', '/duplicates/merges').expect(200)).body as ConnectMergePage;
    expect(done.items[0]).toMatchObject({ id: 'demo-merge', state: 'done', by: 'admin' });
    expect(JSON.stringify(done)).not.toContain(ids[0]);
    await call('post', '/duplicates/merges/demo-merge/undo', { reason: REASON }).expect(200);
    expect(sc.ctl.merged[0]!.state).toBe('undone');
    expect(await audit('connect.duplicates.undo')).toMatchObject({ target_id: 'demo-merge', reason: REASON });
  });

  it('keeps two accounts of one panel two people, and says what an older SampConnect can’t do', async () => {
    const [a, b] = [await person({ t2o: 'w3' }), await person({ t2o: 'w4' })];
    await connect.tick();
    sc.ctl.twin = { ids: ['c'.repeat(24), 'd'.repeat(24)], persons: [a, b], blocks: [] };
    const body = { a: 'c'.repeat(24), b: 'd'.repeat(24), reason: REASON };
    await call('post', '/duplicates/merges', body).expect(200, { separate: true });
    await connect.enforcing;
    sc.ctl.old = true;
    expect((await call('get', '/duplicates').expect(200)).body).toMatchObject({ supported: false, total: 0 });
    await call('post', '/duplicates/merges', body).expect(409);
    sc.ctl.old = false;
  });

  it('looks again for the same e-mail on two panels', async () => {
    const identity = t.app.get(IdentityService);
    const two = async (n: string, o: Parameters<typeof person>[1] = {}) => {
      const x = await person({ t2o: `${n}a` }, o);
      const y = await person({ mfr: `${n}b` }, o);
      await sql.query(
        `update source_identity set email_hash = $1, email_verification = 'verified' where source_member_id in ($2, $3)`,
        [`demo-hash-${n}`, `${n}a`, `${n}b`],
      );
      return [x, y] as const;
    };
    const ownerOf = async (m: string) =>
      (await sql.query('select master_person_id as id from source_identity where source_member_id = $1', [m]))
        .rows[0].id as string;
    const matches = async (m: string) =>
      (
        await sql.query(
          `select c.status::text from identity_match_candidate c join source_identity s on s.id = c.source_identity_id
           where s.source_member_id = $1 order by c.created_at`,
          [m],
        )
      ).rows.map((r) => r.status);

    const [free] = await two('r1');
    // both have an account in SampConnect already: a person decides
    const [had] = await two('r2');
    await connect.tick();
    const [, freeNew] = await two('r3');
    const [, teenB] = await two('r4', { category: 'teen', minor: true, dob: '2011-05-05' });
    await sql.query(
      `update source_identity set email_verification = 'unverified' where source_member_id = 'r1b'`,
    );
    expect(await identity.recheck('live')).toEqual({ joined: 1, toReview: 3 });
    expect(await ownerOf('r3b')).not.toBe(freeNew);
    expect(await ownerOf('r3b')).toBe(await ownerOf('r3a'));
    expect(await ownerOf('r4b')).toBe(teenB);
    expect([await matches('r1b'), await matches('r2b')]).toEqual([['pending'], ['pending']]);
    expect([await ownerOf('r1a'), await ownerOf('r2a')]).toEqual([free, had]);
    // again: nothing twice
    expect(await identity.recheck('live')).toEqual({ joined: 0, toReview: 0 });
    // what was rejected stays apart, also when both are confirmed and new
    const [x5, y5] = await two('r5');
    await sql.query(
      `insert into identity_match_candidate (data_mode, source_identity_id, candidate_person_id, rule, status)
       select 'live', id, $1, 'exact_email_keyed_hash', 'rejected' from source_identity where source_member_id = 'r5b'`,
      [x5],
    );
    expect(await identity.recheck('live')).toEqual({ joined: 0, toReview: 0 });
    expect(await ownerOf('r5b')).toBe(y5);
  });

  it('waits for a panel whose build does not know Connect yet', async () => {
    offer('mho', false);
    const r = await call('put', '/panels/mho', panelBody({ listing: 'join' })).expect(200);
    expect(r.body.problem).toMatch(/1\.20\.0/);
    offer('mho', true);
    await connect.tick();
    expect((await call('get', '').expect(200)).body.panels[2]).toMatchObject({
      supported: true,
      problem: null,
    });
  });

  it('finds out by itself that a panel was updated', async () => {
    offer('mho', false);
    panels.ctl.contract = true;
    try {
      const r = await call('put', '/panels/mho', panelBody({ listing: 'join' })).expect(200);
      expect(r.body.problem).toBeNull();
      expect(t.app.get(ConnectorRegistry).contract('mho')).toMatchObject({
        source: 'discovered',
        version: PANEL_CONTRACT_VERSION,
      });
    } finally {
      panels.ctl.contract = false;
      for (const b of BRANDS) offer(b, true);
    }
  });

  it('never mixes DEMO and live people', async () => {
    const mode = (v: string) =>
      sql.query(`update connect_account set data_mode = $1 where person_id = $2`, [v, multi]);
    await mode('demo');
    await call('post', '/runs', { kind: 'dry_run', reason: REASON }).expect(409);
    await mode('live');
  });

  it('suspends and restores with a reason, on the record', async () => {
    await call('post', `/people/${multi}/suspend`, { reason: REASON }, 'manager').expect(403);
    await call('post', `/people/${multi}/suspend`, {}).expect(400);
    expect((await call('post', `/people/${multi}/suspend`, { reason: REASON }).expect(200)).body.state).toBe(
      'suspended',
    );
    expect((await account(multi)).state).toBe('suspended');
    expect(await audit('connect.person.suspend')).toMatchObject({ target_id: multi, reason: REASON });
    await call('post', `/people/${multi}/restore`, { reason: REASON }).expect(200);
  });

  it('opens Connect for the team as themselves, and closes it when they leave MADP', async () => {
    const r = (await call('post', '/open', {}, 'support').expect(200)).body;
    const [{ id }] = (await sql.query(`select id from admin_user where email = 'c.support@example.invalid'`))
      .rows;
    expect(r.url).toBe(`https://connect.example.invalid/launch#code=madp-${id}`);
    expect(sc.people.get(`staff-${id}`)).toMatchObject({ host: false, audience: 'adult', active: true });
    expect(JSON.stringify(sc.people.get(`staff-${id}`))).not.toContain('@');
    await call('post', '/open', {}).expect(200);
    expect([...sc.people.values()].filter((p) => p.host)).toHaveLength(0);
    await sql.query('update admin_user set is_active = false where id = $1', [id]);
    await connect.tick();
    expect(sc.people.get(`staff-${id}`)!.active).toBe(false);
  });

  it('says how many accounts are active, in numbers only', async () => {
    const a = (await call('get', '/analytics', undefined, 'manager').expect(200)).body;
    expect(a.activity.all).toEqual({ accounts: 3, day: 1, week: 2, month: 3 });
    expect((await call('get', '/analytics', undefined, 'mfrOnly')).status).toBe(403);
  });

  it('shows a held status with its photo to a moderator only, and never the link to it', async () => {
    await call('get', '/reports', undefined, 'manager').expect(403);
    await call('get', '/reports/demo-report-1/media', undefined, 'manager').expect(403);
    const q = await call('get', '/reports').expect(200);
    expect(q.body.reports[0]).toMatchObject({
      automatic: true,
      removedBefore: 2,
      media: { mimeType: 'image/png' },
    });
    expect(q.text).not.toContain('sig=');
    // read from SampConnect's own saved address, whatever host the link names
    const f = await call('get', '/reports/demo-report-1/media').expect(200);
    expect(f.headers['content-type']).toBe('image/png');
    expect(f.headers['cache-control']).toContain('no-store');
    expect(await audit('connect.report.media')).toMatchObject({ target_id: 'demo-report-1' });
    sc.ctl.mediaType = 'text/html';
    await call('get', '/reports/demo-report-1/media').expect(404);
    await call('get', '/reports/demo-report-2/media').expect(404);
    await call('post', '/reports/demo-report-1/action', {
      action: 'remove_content',
      note: 'Not allowed',
    }).expect(200);
    expect(sc.calls.at(-1)!.body).toEqual({ action: 'remove_content', note: 'Not allowed' });
    expect(await audit('connect.report.remove_content')).toMatchObject({ reason: 'Not allowed' });
  });

  describe('the basic profile', () => {
    type Sent = {
      people: { personId: string; fields: Record<string, { value: string; verified: boolean }> }[];
    };
    const sent = () => sc.calls.filter((c) => c.path === '/admin/basics').map((c) => c.body as Sent);
    let who: string;
    const answer = (panel: Brand, member: string, question: string, values: string[], at: string) =>
      t.app.get(Mongo).profileAnswers.updateOne(
        { panel, dataMode: 'live', sourceMemberId: member, sourceQuestionId: question },
        {
          $set: {
            personId: who,
            questionVersion: 1,
            values,
            sensitivity: 'standard',
            sourceUpdatedAt: new Date(at),
            ingestedAt: new Date(),
            importJobId: 'x',
          },
        },
        { upsert: true },
      );
    beforeAll(async () => {
      // an earlier test may have changed what is on: everything open again
      await setAccess({ panelsOff: [] });
      await call('put', '/auto', { on: true, reason: REASON }).expect(200);
      who = await person({ t2o: 'b1', mfr: 'b2', mho: 'b3' });
      await sql.query(
        `update source_identity set phone_verification = 'verified', gender = 'female', phone_enc = $2, source_updated_at = '2026-01-01' where master_person_id = $1 and panel = 'mfr'`,
        [who, t.app.get(FieldCrypto).encrypt('+15550002222')],
      );
      await run('provision');
      await t.app.get(Mongo).questionVersions.insertOne({
        panel: 'mho',
        dataMode: 'live',
        sourceQuestionId: 'patient-jobrole',
        version: 1,
        contentHash: 'x',
        label: 'Job title',
        type: 'select',
        parent: null,
        sourceCategories: [],
        options: [{ value: '3d-artist', label: '3D artist', parentValues: [], isExclusive: false }],
        questionnaires: [],
        sensitivity: 'special_category',
        firstSeenAt: new Date(),
        importJobId: 'x',
      });
      await answer('mho', 'b3', 'patient-jobrole', ['3d-artist'], '2026-06-01');
      await answer('t2o', 'b1', 'jobrole', ['Painter'], '2026-01-01');
      await answer('t2o', 'b1', 'hobbies', ['Acting', 'Chess'], '2026-01-01');
      await answer('mho', 'b3', 'sector', ['Private'], '2026-01-01');
      // MADP keeps no copy of this list
      await answer('mho', 'b3', 'employment-department', ['human-resources'], '2026-01-01');
      for (const q of ['religion', 'ethnicity', 'hhi', 'diabetes-type', 'cg-condition'])
        await answer('mho', 'b3', q, ['SECRET'], '2026-06-01');
    }, 60_000);
    beforeEach(() => {
      sc.ctl.wanted = [];
      sc.ctl.notJoined.clear();
    });

    it('goes only for those SampConnect asks for, and never a health or survey answer', async () => {
      await connect.tick();
      expect(sent()).toHaveLength(0);
      sc.ctl.wanted = [who];
      expect(await connect.sendWantedBasics()).toBe(1);
      const [{ people }] = sent() as [Sent];
      expect(people).toHaveLength(1);
      const { fields } = people[0]!;
      expect(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value]))).toMatchObject({
        firstName: 'Asha',
        lastName: 'Devi',
        dateOfBirth: '1990-01-01',
        gender: 'Female',
        country: 'IN',
        city: 'Pune',
        state: 'Maharashtra',
        occupation: '3D artist',
        hobbies: 'Acting, Chess',
        department: 'Human resources',
      });
      // the number a panel checked wins, and says so
      expect(fields.mobile).toMatchObject({ value: '+15550002222', verified: true });
      expect(fields.email!.verified).toBe(false);
      expect(fields).not.toHaveProperty('specialisation');
      expect(fields.workSector!.value).toBe('Private');
      // consumers and patients: nothing is open by itself
      expect(JSON.stringify(fields)).not.toContain('"open"');
      expect(JSON.stringify(fields)).not.toMatch(/SECRET|mho|t2o|mfr|patient/);
      const row = (await sql.query('select * from connect_basics where person_id = $1', [who])).rows[0];
      expect(JSON.stringify(row)).not.toMatch(/Asha|55500/);
    });

    it('opens the career of business and healthcare professionals, and of nobody else', async () => {
      const segment = (panel: Brand, category: string) =>
        sql.query('update category_membership set category = $3 where master_person_id = $1 and panel = $2', [
          who,
          panel,
          category,
        ]);
      const read = async () => {
        sc.calls.length = 0;
        sc.ctl.wanted = [who];
        await connect.sendWantedBasics();
        return sent()[0]!.people[0]!.fields as Record<string, { value: string; open?: boolean }>;
      };
      await answer('t2o', 'b1', 'add-company', ['acme-tools'], '2026-01-01');
      await answer('t2o', 'b1', 'orgwebsite', ['https://acme-tools.example'], '2026-01-01');
      await answer('mho', 'b3', 'website', ['https://asha.example'], '2026-06-01');
      await answer('t2o', 'b1', 'sector', ['Automotive Sector'], '2026-01-01');
      await answer('t2o', 'b1', 'orgsize', ['11-50'], '2026-01-01');
      await answer('mho', 'b3', 'doc-expertise', ['Surgeons'], '2026-01-01');
      await answer('mho', 'b3', 'doc-specialization', ['Cardiology'], '2026-01-01');
      await answer('mho', 'b3', 'facility-type', ['Hospital'], '2026-01-01');
      await answer('mho', 'b3', 'email-id', ['asha@clinic.example'], '2019-01-01');
      await answer('mho', 'b3', 'cg-professional-caregivingtype', ['Other '], '2026-01-01');
      await segment('mho', 'caregiver');
      expect(JSON.stringify(await read())).not.toContain('"open"');

      await segment('t2o', 'business_professional');
      let f = await read();
      // the newer job title is the patient's or caregiver's: the one of the professional account goes first
      expect(f.occupation).toMatchObject({ value: 'Painter', open: true });
      expect(f.company).toMatchObject({ value: 'acme-tools', open: true });
      expect(f.companyWebsite).toMatchObject({ value: 'https://acme-tools.example', open: true });
      expect(f.sector).toMatchObject({ value: 'Automotive Sector', open: true });
      expect(f.companySize).toMatchObject({ value: '11-50 people', open: true });
      expect(f.profession).toMatchObject({ value: 'Surgeons' });
      for (const id of ['profession', 'specialisation', 'workplace', 'gender', 'firstName', 'hobbies'])
        expect(f[id], id).not.toHaveProperty('open');
      expect(f).not.toHaveProperty('careType');

      await segment('mho', 'healthcare_professional');
      f = await read();
      for (const id of ['profession', 'specialisation', 'workplace', 'workSector'])
        expect(f[id], id).toMatchObject({ open: true });
      // a way to reach somebody is never open by itself
      expect(f.workEmail).toMatchObject({ value: 'asha@clinic.example' });
      for (const id of ['workEmail', 'email', 'mobile', 'dateOfBirth'])
        expect(f[id], id).not.toHaveProperty('open');
      await segment('t2o', 'consumer');
      await segment('mho', 'consumer');
      await t.app.get(Mongo).profileAnswers.deleteOne({ personId: who, sourceQuestionId: 'email-id' });
      await connect.refreshBasics();
      sc.calls.length = 0;
    });

    it('follows a change on the panel, and nothing goes twice', async () => {
      await connect.refreshBasics();
      expect(sent()).toHaveLength(0);
      await answer('t2o', 'b1', 'hobbies', ['Chess'], '2026-07-01');
      expect(await connect.refreshBasics()).toBe(1);
      expect(sent()[0]!.people[0]!.fields.hobbies!.value).toBe('Chess');
    });

    it('takes the alternate contact encrypted, never into MongoDB', async () => {
      const ingest = t.app.get(IngestionService) as unknown as {
        ingestAnswers: (...a: unknown[]) => Promise<number>;
      };
      const say = (q: string, v: string) => ({
        sourceMemberId: 'b1',
        sourceQuestionId: q,
        values: v ? [v] : [],
        sourceUpdatedAt: null,
      });
      const take = (answers: object[]) =>
        ingest.ingestAnswers('t2o', 'live', 'x', answers, new Map([['b1', who]]), new Map());
      const three = [
        say('alternate-email', 'other@example.invalid'),
        say('alternate-phone', '15550003333'),
        say('zipcode', '411001'),
        say('workemail', 'asha@acme.example.invalid'),
        say('mail', 'main@example.invalid'),
      ];
      expect(await take(three)).toBe(1);
      expect(await take(three)).toBe(0);
      const kept = await t.app.get(Mongo).profileAnswers.find({ sourceMemberId: 'b1' }).toArray();
      expect(JSON.stringify(kept)).not.toMatch(/example\.invalid|1555000|411001/);
      const enc = (
        await sql.query(
          `select extra_contact_enc e from source_identity where panel = 't2o' and source_member_id = 'b1'`,
        )
      ).rows[0].e as string;
      expect(enc).not.toContain('411001');
      await connect.refreshBasics();
      expect(sent()[0]!.people[0]!.fields).toMatchObject({
        altEmail: { value: 'other@example.invalid', verified: false },
        altMobile: { value: '15550003333' },
        postalCode: { value: '411001' },
        workEmail: { value: 'asha@acme.example.invalid', verified: false },
      });
      await take([say('zipcode', '')]);
      sc.calls.length = 0;
      await connect.refreshBasics();
      expect(sent()[0]!.people[0]!.fields).not.toHaveProperty('postalCode');
    });

    it('stops for who left, and leaves an older SampConnect alone', async () => {
      sc.ctl.notJoined.add(who);
      await answer('t2o', 'b1', 'hobbies', ['Acting'], '2026-08-01');
      await connect.refreshBasics();
      expect((await sql.query('select 1 from connect_basics where person_id = $1', [who])).rowCount).toBe(0);
      sc.ctl.old = true;
      try {
        expect(await connect.sendWantedBasics()).toBeNull();
      } finally {
        sc.ctl.old = false;
      }
      const asked = sc.calls.length;
      expect(await connect.sendWantedBasics()).toBeNull();
      expect(sc.calls).toHaveLength(asked);
    });
  });

  describe('attributes, badges and titles', () => {
    const attribute = {
      label: 'Sales Executive',
      group: 'professional',
      credential: false,
      active: true,
      words: ['selling'],
      reason: REASON,
    };
    it('are read by who sees SampConnect and changed by a Super Admin only, one at a time', async () => {
      expect((await call('get', '/profiles', undefined, 'manager').expect(200)).body.attributes).toHaveLength(
        1,
      );
      await call('put', '/profiles/attributes/sales-executive', attribute, 'manager').expect(403);
      await call('get', '/profiles/checks', undefined, 'manager').expect(403);
      await call('put', '/profiles/attributes/sales-executive', attribute).expect(404);
      await call('put', '/profiles/attributes/sales-executive', { ...attribute, add: true }).expect(200);
      await call('put', '/profiles/attributes/sales-executive', { ...attribute, add: true }).expect(409);
      await call('put', '/profiles/attributes/gamer', { ...attribute, group: 'consumer' }).expect(409);
      await call('put', '/profiles/attributes/x-y', { ...attribute, label: '<b>', add: true }).expect(400);
      await call('put', '/profiles/attributes/sales-executive', { ...attribute, active: false }).expect(200);
      expect(sc.options.attributes).toEqual([
        expect.objectContaining({ id: 'gamer' }),
        expect.objectContaining({ id: 'sales-executive', active: false, words: ['selling'] }),
      ]);
      expect(sc.options.attributes[1]).not.toHaveProperty('reason');
      expect(await audit('connect.profiles.attribute')).toMatchObject({
        target_id: 'sales-executive',
        before: { active: true },
        after: { active: false },
        reason: REASON,
      });
    });

    it('switch badges off for everyone, and add one with its meaning', async () => {
      const badge = {
        label: 'Mentor',
        color: 'gold',
        meanings: ['networking'],
        active: true,
        reason: REASON,
      };
      await call('put', '/profiles/badges/mentor', { ...badge, add: true }).expect(200);
      expect(sc.options.badges.at(-1)).toMatchObject({ id: 'mentor', meanings: ['networking'] });
      await call('patch', '/profiles/switches', { customBadges: false, reason: REASON }).expect(200);
      expect(sc.options).toMatchObject({ badgesOn: true, customBadges: false });
      expect(await audit('connect.profiles.switches')).toMatchObject({
        before: { customBadges: true },
        after: { customBadges: false },
      });
    });

    it('take a tab and a filter out of the Network', async () => {
      const b = { segments: ['consumer', 'professional'], peopleFilters: ['countries'], reason: REASON };
      await call('patch', '/profiles/switches', b).expect(200);
      expect(sc.options).toMatchObject({ segments: b.segments, peopleFilters: ['countries'] });
      expect(await audit('connect.profiles.switches')).toMatchObject({
        before: { peopleFilters: ['countries', 'status', 'skills'] },
        after: { segments: b.segments },
      });
      await call('patch', '/profiles/switches', { ...b, segments: ['teen'] }).expect(400);
    });

    it('check a title with a reason, and show who decided', async () => {
      const { items } = (await call('get', '/profiles/checks').expect(200)).body;
      expect(items[0]).toMatchObject({ label: 'Cardiologist', state: 'waiting' });
      expect(items[0]).not.toHaveProperty('userId');
      const path = `/profiles/checks/${encodeURIComponent(items[0].id)}`;
      await call('post', path, { verified: true }).expect(400);
      await call('post', path, { verified: true, note: 'Found', reason: REASON }).expect(200);
      expect(sc.calls.at(-1)!.body).toEqual({ verified: true, note: 'Found' });
      const after = (await call('get', '/profiles/checks').expect(200)).body.items[0];
      expect(after.state).toBe('verified');
      expect(after.decidedBy).not.toMatch(/madp:|^An admin$/);
      expect(await audit('connect.profiles.title_verified')).toMatchObject({ reason: REASON });
    });

    it('say it when SampConnect is an older build', async () => {
      sc.ctl.old = true;
      try {
        expect((await call('get', '/profiles').expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('jobs', () => {
    it('have switches and limits a Super Admin changes, with the reason kept', async () => {
      expect((await call('get', '/jobs/settings', undefined, 'manager').expect(200)).body.review).toBe(
        'marked',
      );
      const b = { review: 'all', offTypes: ['temporary'], reason: REASON };
      await call('patch', '/jobs/settings', b, 'manager').expect(403);
      await call('patch', '/jobs/settings', { ...b, postsPerDay: 0 }).expect(400);
      // Nobody uploads a CV any more, so there is no switch for it.
      await call('patch', '/jobs/settings', { cv: true, reason: REASON }).expect(400);
      await call('patch', '/jobs/settings', b).expect(200);
      expect(sc.calls.at(-1)!.body).toEqual({ review: 'all', offTypes: ['temporary'] });
      expect(await audit('connect.jobs.settings')).toMatchObject({
        before: { review: 'marked', offTypes: [] },
        after: { review: 'all', offTypes: ['temporary'] },
        reason: REASON,
      });
    });

    it('are listed without who applied, and taken down and brought back with a reason', async () => {
      await call('get', '/jobs', undefined, 'manager').expect(403);
      const { items } = (await call('get', '/jobs?status=open&q=sales').expect(200)).body;
      expect(items[0]).toMatchObject({ jobId: 'demo-job-1', postedBy: 'Demo Member', applications: 2 });
      expect(JSON.stringify(items)).not.toContain('demo-poster');
      await call('post', '/jobs/demo-job-1/remove', {}).expect(400);
      await call('post', '/jobs/demo-job-1/remove', { reason: REASON }).expect(200);
      expect(sc.calls.at(-1)!).toMatchObject({ body: { reason: REASON } });
      expect(await audit('connect.jobs.removed')).toMatchObject({ target_id: 'demo-job-1', reason: REASON });
      await call('post', '/jobs/demo-job-1/restore', { reason: REASON }).expect(200);
      expect(await audit('connect.jobs.restored')).toMatchObject({ reason: REASON });
      await call('post', '/jobs/demo-none/remove', { reason: REASON }).expect(404);
    });

    it('are put online after a check and featured, each with a reason', async () => {
      await call('post', '/jobs/demo-job-1/release', {}).expect(400);
      await call('post', '/jobs/demo-job-1/release', { reason: REASON }, 'manager').expect(403);
      await call('post', '/jobs/demo-job-1/release', { reason: REASON }).expect(200);
      expect(await audit('connect.jobs.released')).toMatchObject({ target_id: 'demo-job-1', reason: REASON });
      await call('post', '/jobs/demo-job-1/feature', { on: true, reason: REASON }).expect(200);
      expect(sc.calls.at(-1)!.body).toEqual({ on: true });
      expect((await call('get', '/jobs').expect(200)).body.items[0].featured).toBe(true);
    });

    it('have companies whose tick only the team gives', async () => {
      await call('get', '/jobs/companies', undefined, 'manager').expect(403);
      const { items } = (await call('get', '/jobs/companies').expect(200)).body;
      expect(items[0]).toMatchObject({ name: 'Demo company', addedBy: 'Demo Member', verified: false });
      expect(JSON.stringify(items)).not.toContain('demo-poster');
      const verify = '/jobs/companies/demo-company-1/verify';
      await call('post', verify, { on: true }).expect(400);
      await call('post', verify, { on: true, reason: REASON }).expect(200);
      expect(await audit('connect.jobs.company_verified')).toMatchObject({
        target_id: 'demo-company-1',
        reason: REASON,
      });
      expect((await call('get', '/jobs/companies').expect(200)).body.items[0].verified).toBe(true);
    });
  });

  describe('link security', () => {
    const at = (path = '') => `/security${path}`;
    const policy = {
      links: { scan: true, warn: false, reports: true, keepDays: 90 },
      rules: { shortLinks: 'warn', unreachable: 'allow', newDomains: 'warn', downloads: 'block' },
    };

    it('has settings and two lists of websites, each change with its reason in the audit log', async () => {
      expect((await call('get', at()).expect(200)).body).toMatchObject({ pending: 1, removed: 2 });
      await call('patch', at(), policy).expect(400);
      await call('patch', at(), { ...policy, trustedDomains: [], reason: REASON }).expect(400);
      const short = { ...policy, links: { ...policy.links, keepDays: 5 }, reason: REASON };
      await call('patch', at(), short).expect(400);
      await call('patch', at(), { ...policy, reason: REASON }).expect(200);
      expect(sc.calls.at(-1)).toMatchObject({ method: 'PATCH', body: policy });
      expect(await audit('connect.links.settings')).toMatchObject({
        before: { links: { warn: true, keepDays: 365 } },
        after: { links: { warn: false, keepDays: 90 } },
        reason: REASON,
      });
      const site = { action: 'block', website: 'https://www.New-Scam.example/win?a=1', reason: REASON };
      await call('post', at('/websites'), { ...site, website: 'not a website' }).expect(400);
      await call('post', at('/websites'), site).expect(200);
      expect(sc.calls.at(-1)!.body).toEqual({ action: 'block', website: 'new-scam.example' });
      expect(await audit('connect.links.website_block')).toMatchObject({
        target_id: 'new-scam.example',
        reason: REASON,
      });
    });

    it('lists records without the full address; opening one and deciding are written down', async () => {
      const page = (await call('get', at('/links?view=pending&q=scam')).expect(200)).body;
      expect(page.items[0]).toMatchObject({ website: 'new-scam.example', address: null });
      await call('get', at('/links?view=everything')).expect(400);
      expect((await call('get', at('/links/demo-link-1')).expect(200)).body.address).toContain('win?');
      const opened = await audit('connect.links.opened');
      expect(opened).toMatchObject({ target_id: 'demo-link-1' });
      expect(JSON.stringify(opened)).not.toContain('demo@example.invalid');
      await call('get', at('/links/demo-none')).expect(404);
      await call('post', at('/links/demo-link-1/decision'), { action: 'confirm' }).expect(400);
      await call('post', at('/links/demo-link-1/decision'), { action: 'confirm', reason: REASON }).expect(
        200,
      );
      expect(sc.calls.at(-1)!.body).toEqual({ action: 'confirm', note: REASON });
      expect(await audit('connect.links.confirmed')).toMatchObject({ reason: REASON });
    });

    it('is closed for everybody without its right, and says so when SampConnect is older', async () => {
      for (const who of ['manager', 'mfrOnly']) {
        await call('get', at(), undefined, who).expect(403);
        await call('get', at('/links'), undefined, who).expect(403);
        await call('patch', at(), { ...policy, reason: REASON }, who).expect(403);
      }
      sc.ctl.old = true;
      try {
        expect((await call('get', at()).expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('community posts', () => {
    const at = (path = '') => `/community-posts${path}`;
    const HEX = 'c'.repeat(24);
    const post = {
      format: 'post',
      everyone: false,
      communityIds: [HEX],
      title: 'A new survey',
      text: 'Secret launch words',
      media: [],
      links: [{ label: 'Open', url: 'https://example.invalid' }],
      pinned: false,
      comments: true,
      alert: true,
      when: 'now',
    };

    it('are written, changed and deleted by who may manage SampConnect, and logged without the text', async () => {
      await call('get', at(), undefined, 'manager').expect(200);
      await call('post', at(), post, 'manager').expect(403);
      expect((await call('post', at(), post).expect(200)).body.postId).toBe(HEX);
      expect(sc.calls.at(-1)).toMatchObject({ method: 'POST', body: { title: 'A new survey', alert: true } });
      const log = await audit('connect.posts.created');
      expect(log).toMatchObject({ target_id: HEX, after: { state: 'published', title: 'A new survey' } });
      expect(JSON.stringify(log)).not.toContain('Secret launch');
      await call('put', at(`/${HEX}`), { ...post, when: 'draft' }).expect(200);
      await call('patch', at(`/${HEX}`), { hidden: true }).expect(200);
      expect(await audit('connect.posts.changed')).toMatchObject({ after: { hidden: true } });
      await call('patch', at(`/${HEX}`), { views: 5 }).expect(400);
      await call('post', at('/delete'), { ids: [HEX] }, 'manager').expect(403);
      expect((await call('post', at('/delete'), { ids: [HEX, 'd'.repeat(24)] }).expect(200)).body).toEqual({
        deleted: 2,
      });
      expect(await audit('connect.posts.deleted')).toMatchObject({ metadata: { deleted: 2 } });
      expect((await call('post', at('/reach'), { everyone: true, communityIds: [] })).body.members).toBe(7);
    });

    it('go to member types by a neutral code, and communities about health to followers only', async () => {
      const [c] = (await call('get', at('/communities'), undefined, 'manager').expect(200)).body;
      expect(c.segments).toHaveLength(1);
      expect(c.groups).toBeUndefined();
      const save = {
        name: 'Demo community',
        description: '',
        icon: 'star',
        color: 'teal',
        careful: false,
        segments: c.segments,
        on: true,
      };
      await call('post', at('/communities'), save, 'manager').expect(403);
      await call('post', at('/communities'), save).expect(200);
      expect(sc.calls.at(-1)!.body).toMatchObject({ name: 'Demo community', groups: ['g1'] });
      expect(JSON.stringify(sc.calls.at(-1)!.body)).not.toContain(c.segments[0]);
      await call('post', at('/communities'), { ...save, careful: true }).expect(400);
      await call('put', at(`/communities/${HEX}`), { ...save, segments: ['demo-none'] }).expect(404);
      await call('put', at('/communities/order'), { ids: [HEX] }).expect(200);
      await call('delete', at(`/communities/${HEX}`)).expect(200);
      expect(await audit('connect.posts.community_deleted')).toMatchObject({ target_id: HEX });
    });

    it('take a file in parts and give it back whole or in part', async () => {
      const file = { kind: 'video', mimeType: 'video/mp4', size: 1_000_000, width: 720, height: 1280 };
      await call('post', at('/media'), { ...file, mimeType: 'text/html' }).expect(400);
      expect((await call('post', at('/media'), file).expect(200)).body.pieces).toBe(2);
      const piece = (who: string, bytes: Buffer) =>
        call('post', at(`/media/${HEX}/pieces/0`), undefined, who)
          .set('content-type', 'application/octet-stream')
          .send(bytes);
      await piece('manager', Buffer.from('x')).expect(403);
      await piece('super', Buffer.alloc(900 * 1024 + 1)).expect(413);
      await piece('super', Buffer.from([0, 255, 7])).expect(200);
      expect(sc.calls.at(-1)).toMatchObject({ method: 'PUT', body: Buffer.from([0, 255, 7]) });
      await call('post', at(`/media/${HEX}/finish`)).expect(200);
      const part = await call('get', at(`/media/${HEX}`))
        .set('range', 'bytes=0-4')
        .expect(206);
      expect(part.headers).toMatchObject({ 'content-type': 'video/mp4', 'content-range': 'bytes 0-4/9' });
    });

    it('show comments with names only to who may manage, and every look is logged', async () => {
      await call('get', at(`/${HEX}/comments`), undefined, 'manager').expect(403);
      const r = (await call('get', at(`/${HEX}/comments`)).expect(200)).body;
      expect(r.items).toEqual([
        { commentId: HEX, name: 'Demo Member', text: 'Nice', at: expect.any(String) },
      ]);
      expect(await audit('connect.posts.comments_read')).toMatchObject({ metadata: { shown: 1 } });
      await call('delete', at(`/comments/${HEX}`)).expect(200);
      expect(await audit('connect.posts.comment_removed')).toMatchObject({ target_id: HEX });
    });

    it('have settings that need a reason, and say so when SampConnect is older', async () => {
      await call('patch', at('/settings'), { videoMaxMb: 200 }).expect(400);
      await call('patch', at('/settings'), { videoMaxMb: 900, reason: REASON }).expect(400);
      await call('patch', at('/settings'), { videoMaxMb: 200, reason: REASON }).expect(200);
      expect(await audit('connect.posts.settings')).toMatchObject({
        before: { videoMaxMb: 100 },
        after: { videoMaxMb: 200 },
        reason: REASON,
      });
      sc.ctl.old = true;
      try {
        expect((await call('get', at()).expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('daily news', () => {
    const at = (path = '') => `/news${path}`;
    const HEX = 'c'.repeat(24);
    const story = {
      title: 'A room opens',
      text: 'Secret launch words',
      lang: 'en',
      cats: ['world'],
      when: 'now',
    };

    it('is written, changed and deleted by who may manage SampConnect, and logged without the text', async () => {
      await call('get', at('/own?page=2'), undefined, 'manager').expect(200);
      expect(sc.calls.at(-1)!.path).toMatch(/news\/own\?.*page=1/);
      await call('post', at('/own'), story, 'manager').expect(403);
      expect((await call('post', at('/own'), story).expect(200)).body.id).toBe(HEX);
      expect(sc.calls.at(-1)).toMatchObject({
        method: 'POST',
        body: { title: 'A room opens', countries: [] },
      });
      const log = await audit('connect.news.written');
      expect(log).toMatchObject({ target_id: HEX, after: { state: 'published', title: 'A room opens' } });
      expect(JSON.stringify(log)).not.toContain('Secret launch');
      for (const bad of [{ title: 'Hi' }, { cats: [] }, { link: 'javascript:alert(1)' }, { when: 'soon' }])
        await call('post', at('/own'), { ...story, ...bad }).expect(400);
      await call('put', at(`/own/${HEX}`), { ...story, when: 'draft' }).expect(200);
      await call('patch', at(`/own/${HEX}`), { hidden: true }).expect(200);
      expect(await audit('connect.news.changed')).toMatchObject({ after: { hidden: true } });
      await call('delete', at(`/own/${HEX}`), undefined, 'manager').expect(403);
      await call('delete', at(`/own/${HEX}`)).expect(200);
      expect(await audit('connect.news.deleted')).toMatchObject({ target_id: HEX });
    });

    it('takes one small picture and gives it back', async () => {
      const send = (who: string, bytes: Buffer, q = '?w=10&h=8') =>
        call('post', at(`/own/pictures${q}`), undefined, who)
          .set('content-type', 'application/octet-stream')
          .send(bytes);
      await send('manager', Buffer.from('x')).expect(403);
      await send('super', Buffer.from('x'), '').expect(400);
      await send('super', Buffer.alloc(900 * 1024 + 1)).expect(413);
      expect((await send('super', Buffer.from([0, 255, 7])).expect(200)).body).toEqual({ id: HEX });
      expect(sc.calls.at(-1)).toMatchObject({ method: 'POST', body: Buffer.from([0, 255, 7]) });
      const r = await call('get', at(`/own/pictures/${HEX}`)).expect(200);
      expect(r.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff' });
    });

    it('switches sources, and adds one only when its terms were read', async () => {
      const source = {
        name: 'Demo Paper',
        feed: 'https://news.example.invalid/rss',
        home: 'https://news.example.invalid/',
        lang: 'en',
        category: 'world',
        licence: 'CC BY 4.0',
        terms: 'https://news.example.invalid/terms',
      };
      await call('get', at(), undefined, 'manager').expect(200);
      await call('patch', at('/sources/gv-en'), { on: false }, 'manager').expect(403);
      await call('patch', at('/sources/gv-en'), { on: false }).expect(200);
      expect(await audit('connect.news.source_switched')).toMatchObject({
        target_id: 'gv-en',
        after: { on: false },
      });
      await call('post', at('/sources'), source).expect(400);
      await call('post', at('/sources'), {
        ...source,
        termsRead: true,
        feed: 'http://news.example.invalid/',
      }).expect(400);
      await call('post', at('/sources'), { ...source, termsRead: true }).expect(200);
      expect(await audit('connect.news.source_added')).toMatchObject({
        after: { name: 'Demo Paper', termsRead: true },
      });
      await call('delete', at('/sources/own-demo-paper')).expect(200);
      await call('post', at('/try'), { feed: source.feed, lang: 'en', category: 'world' }).expect(200);
      await call('post', at('/run')).expect(200);
      await call('patch', at('/stories/abc_1'), { hidden: true }).expect(200);
      expect(await audit('connect.news.story_set')).toMatchObject({
        target_id: 'abc_1',
        after: { hidden: true },
      });
    });

    it('says so when SampConnect is older', async () => {
      sc.ctl.old = true;
      try {
        expect((await call('get', at()).expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('ready-made messages', () => {
    const at = (path = '') => `/ready-messages${path}`;
    const line = { group: 'general', en: 'Hello there', hi: 'नमस्ते' };

    it('are read by who may look, and changed by who may manage; each change is logged', async () => {
      await call('get', at(), undefined, 'manager').expect(200);
      await call('post', at(), line, 'manager').expect(403);
      expect((await call('post', at(), line).expect(200)).body).toMatchObject({ id: 'new-1', ...line });
      expect(sc.calls.at(-1)).toMatchObject({ method: 'POST', body: line });
      expect(await audit('connect.ready.added')).toMatchObject({ target_id: 'new-1', after: line });
      await call('put', at('/general-1'), { ...line, en: ' Hi ' }).expect(200);
      expect(sc.calls.at(-1)).toMatchObject({ method: 'PUT', body: { en: 'Hi' } });
      await call('patch', at('/general-1'), { on: false }, 'manager').expect(403);
      await call('patch', at('/general-1'), { on: false }).expect(200);
      expect(await audit('connect.ready.switched')).toMatchObject({
        target_id: 'general-1',
        after: { on: false },
      });
      await call('delete', at('/general-1')).expect(200);
      expect(await audit('connect.ready.removed')).toMatchObject({ target_id: 'general-1' });
    });

    it('need both languages and stay short', async () => {
      for (const bad of [{ hi: '' }, { en: 'x'.repeat(161) }, { group: '../x' }, { extra: 1 }])
        await call('post', at(), { ...line, ...bad }).expect(400);
    });

    it('say so when SampConnect is older', async () => {
      sc.ctl.old = true;
      try {
        expect((await call('get', at()).expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('terms and privacy', () => {
    const at = (path = '') => `/legal${path}`;
    const doc = { title: 'Terms', intro: 'In short', sections: [{ title: 'One', points: ['First'] }] };
    const box = 'I agree to the {terms}, {offers} and {privacy}.';
    const consent = {
      signup: box,
      note: 'Not a yes to offers.',
      login: 'No offers without your yes.',
      appSignup: box,
      appNote: 'Chat in {app}.',
      appLogin: 'Chat in {app}.',
    };
    const text = { terms: doc, offers: doc, privacy: doc, consent };
    const texts = { en: text, hinglish: text };

    it('are read by who may look, and drafted and published by who may manage; each change is logged', async () => {
      await call('get', at(), undefined, 'manager').expect(200);
      expect((await call('get', at('/versions/1'), undefined, 'manager').expect(200)).body.version).toBe(1);
      await call('put', at('/draft'), { texts, rev: 0 }, 'manager').expect(403);
      await call('post', at('/publish'), { rev: 1, note: 'First words' }, 'manager').expect(403);
      await call('delete', at('/draft'), undefined, 'manager').expect(403);

      expect((await call('put', at('/draft'), { texts, rev: 0 }).expect(200)).body.draft.rev).toBe(1);
      expect(sc.calls.at(-1)).toMatchObject({ method: 'PUT', body: { texts, rev: 0 } });
      expect(await audit('connect.legal.draft_saved')).toMatchObject({ after: { rev: 1 } });
      await call('delete', at('/draft')).expect(200);
      expect(await audit('connect.legal.draft_discarded')).toMatchObject({ target_id: 'draft' });
      const out = await call('post', at('/publish'), { rev: 1, note: ' First words ' }).expect(200);
      expect(out.body.live.version).toBe(2);
      expect(await audit('connect.legal.published')).toMatchObject({
        target_id: 'v2',
        after: { version: 2, note: 'First words' },
      });
    });

    it('keep their links, say what changed, and never overwrite a newer draft', async () => {
      const broken = (c: object) => ({
        texts: { ...texts, en: { ...text, consent: { ...consent, ...c } } },
        rev: 0,
      });
      for (const c of [
        { signup: 'I agree.' },
        { signup: `${box} {terms}` },
        { appNote: 'Chat.' },
        { note: '' },
      ])
        await call('put', at('/draft'), broken(c)).expect(400);
      await call('post', at('/publish'), { rev: 1, note: 'x' }).expect(400);
      await call('get', at('/versions/none')).expect(400);
      expect((await call('put', at('/draft'), { texts, rev: 9 }).expect(409)).body.message).toMatch(
        /Somebody else/,
      );
    });

    it('say so when SampConnect is older', async () => {
      sc.ctl.old = true;
      try {
        expect((await call('get', at()).expect(409)).body.message).toMatch(/newest build/);
      } finally {
        sc.ctl.old = false;
      }
    });
  });

  describe('complaints to the Grievance Officer', () => {
    beforeAll(async () => {
      tok.lead = (await t.adminToken('support_lead', 'c.lead@example.invalid')).token;
      tok.agent = (await t.adminToken('support_agent', 'c.agent@example.invalid')).token;
    });
    const ask = (method: 'get' | 'post', path: string, who: string, brand: string, body?: object) =>
      call(method, `/grievances${path}`, body, who).set('x-madp-brand', brand);
    const ONE = '/SC-2026-000002';

    it('are for who may moderate, on the panel picked at the top or all of them', async () => {
      expect((await ask('get', '', 'agent', 'all')).status).toBe(403);
      const all = await ask('get', '?state=overdue', 'lead', 'all');
      expect(all.status, JSON.stringify(all.body)).toBe(200);
      expect(all.body.items).toHaveLength(3);
      expect(all.body.items[1]).toMatchObject({ panel: 'mfr', memberId: 'demo-mfr', overdue: true });
      expect((await ask('get', '', 'lead', 'mho')).body.items).toHaveLength(1);
      expect((await ask('get', ONE, 'lead', 'mfr')).status).toBe(200);
      expect((await ask('get', ONE, 'lead', 't2o')).status).toBe(403);
      expect((await ask('get', '/SC-2026-999999', 'lead', 'all')).status).toBe(404);
      expect((await ask('get', '/x', 'lead', 'all')).status).toBe(400);
    });

    it('are answered with the admin’s name only in MADP, and audited without the words', async () => {
      const body = { clientId: 'demo-answer-1', text: 'We looked into it.', resolve: false };
      expect((await ask('post', `${ONE}/answers`, 'agent', 'all', body)).status).toBe(403);
      expect((await ask('post', `${ONE}/answers`, 'lead', 'mho', body)).status).toBe(403);
      expect(
        (await ask('post', `${ONE}/answers`, 'lead', 'all', { ...body, text: 'Hello {name}' })).status,
      ).toBe(422);
      const r = await ask('post', `${ONE}/answers`, 'lead', 'all', body);
      expect(r.body.state).toBe('acknowledged');
      expect(r.body.replies[0].by).not.toMatch(/^[0-9a-f-]{36}$/);
      const row = await audit('connect.grievance.answer');
      expect(row).toMatchObject({ panel: 'mfr', target_id: 'SC-2026-000002' });
      expect(JSON.stringify(row)).not.toContain('looked into');
      const done = await ask('post', `${ONE}/answers`, 'lead', 'mfr', {
        ...body,
        clientId: 'demo-answer-2',
        resolve: true,
      });
      expect(done.body.state).toBe('resolved');
      expect(await audit('connect.grievance.resolve')).toBeTruthy();
    });
  });

  describe('the support chat', () => {
    // an earlier test closes the first support agent's account
    beforeAll(async () => {
      tok.support = (await t.adminToken('support_agent', 'c.support2@example.invalid')).token;
    });
    const ask = (method: 'get' | 'post' | 'patch', path: string, who: string, brand: string, body?: object) =>
      call(method, `/support${path}`, body, who).set('x-madp-brand', brand);
    const MINE = `/${encodeURIComponent('mfr:demo-mfr')}`;

    it('shows the questions of all panels together, or of the panels the admin has', async () => {
      const all = await ask('get', '', 'support', 'all');
      expect(all.status, JSON.stringify(all.body)).toBe(200);
      expect(all.body.items.map((x: { panel: string }) => x.panel)).toEqual(['t2o', 'mfr', 'mho']);
      expect(all.body.items[0].memberId).toBe('demo-t2o');
      const one = await ask('get', '?state=open', 'support', 'mho');
      expect(one.body.items.map((x: { panel: string }) => x.panel)).toEqual(['mho']);
      expect((await ask('get', '', 'mfrOnly', 'all')).status).toBe(403);
      expect((await ask('get', '', 'mfrOnly', 'mfr')).body.items).toHaveLength(1);
      expect((await ask('get', `/${encodeURIComponent('t2o:demo-t2o')}`, 'mfrOnly', 'mfr')).status).toBe(403);
    });

    it('is answered under the team name, with the admin only in MADP, and audited without the words', async () => {
      const text = 'They arrive today.';
      const body = { clientId: 'demo-client-1', text, close: false };
      expect((await ask('post', `${MINE}/reply`, 'support', 'all', body)).status).toBe(200);
      const sent = sc.calls.at(-1)!;
      expect(sent.body).toEqual(body);
      expect(sent.actor).toMatch(/^[0-9a-f-]{36}$/);
      sc.ctl.answeredBy = sent.actor;
      const chat = await ask('get', MINE, 'support', 'all');
      expect(chat.body.messages[1].by).toBeTruthy();
      expect(chat.body.messages[1].by).not.toBe(sent.actor);
      const row = await audit('connect.support.reply');
      expect(row.panel).toBe('mfr');
      expect(JSON.stringify(row)).not.toContain(text);
      const open = { ...body, text: 'Hello {name}' };
      expect((await ask('post', `${MINE}/reply`, 'support', 'all', open)).status).toBe(422);
    });

    it('is closed and its files opened by who may, and both are audited', async () => {
      expect((await ask('patch', MINE, 'support', 'mfr', { state: 'closed' })).status).toBe(200);
      expect((await audit('connect.support.state')).target_id).toBe('mfr:demo-mfr');
      const f = await ask('get', `${MINE}/files/0123456789`, 'support', 'mfr');
      expect(f.status).toBe(200);
      expect(f.headers['content-type']).toBe('image/png');
      expect(f.headers['content-disposition']).toContain('my%20screen.png');
      expect((await audit('connect.support.file')).target_id).toBe('mfr:demo-mfr');
    });

    it('is given to an admin who may answer, and to nobody else', async () => {
      const chat = await ask('get', MINE, 'support', 'all');
      const me = chat.body.me as string;
      expect(chat.body.team.map((x: { id: string }) => x.id)).toContain(me);
      expect(chat.body.late).toBe(true);
      expect((await ask('patch', MINE, 'support', 'mfr', { assignedTo: me })).status).toBe(200);
      expect((await audit('connect.support.assign')).target_id).toBe('mfr:demo-mfr');
      expect((await ask('get', MINE, 'support', 'mfr')).body.assignedTo.id).toBe(me);
      const other = (await sql.query(`select id from admin_user where email = 'c.manager@example.invalid'`))
        .rows[0].id;
      expect((await ask('patch', MINE, 'support', 'mfr', { assignedTo: other })).status).toBe(403);
      expect((await ask('patch', MINE, 'support', 'mfr', {})).status).toBe(400);
      await ask('get', '?who=me&state=late', 'support', 'mfr');
      expect(sc.calls.at(-1)!.path).toContain(`assignedTo=${me}`);
      expect((await ask('get', '/count', 'support', 'mfr')).body).toEqual({ waiting: 1, late: 1 });
    });

    it('takes a file of up to 1 MB, a reaction and an answer to a poll', async () => {
      const file = (bytes: Buffer, name = 'demo.txt') =>
        request(t.server)
          .post(`/api/v1/connect/support${MINE}/files?name=${name}`)
          .set('authorization', `Bearer ${tok.support}`)
          .set('x-madp-brand', 'mfr')
          .set('content-type', 'application/octet-stream')
          .send(bytes);
      const f = await file(Buffer.from('demo'));
      expect(f.status, JSON.stringify(f.body)).toBe(200);
      expect((await file(Buffer.alloc(1_048_577))).status).toBe(413);
      const reply = { clientId: 'demo-client-2', fileId: f.body.fileId };
      expect((await ask('post', `${MINE}/reply`, 'support', 'mfr', reply)).status).toBe(200);
      expect(sc.calls.at(-1)!.body).toMatchObject({ fileId: '0123456789', text: '' });
      const put = (path: string, body: object) =>
        call('put', `/support${MINE}/messages/01234567/${path}`, body, 'support').set('x-madp-brand', 'mfr');
      expect((await put('reaction', { emoji: '👍' })).status).toBe(200);
      expect((await put('reaction', { emoji: 'words' })).status).toBe(400);
      expect((await put('vote', { options: [0] })).status).toBe(200);
    });
  });

  describe('a message to everybody', () => {
    const ask = (method: 'get' | 'post', path: string, who: string, brand: string, body?: object) =>
      call(method, `/broadcasts${path}`, body, who).set('x-madp-brand', brand);
    const text = 'Demo: the new games are here.';

    it('is only for admins with that right', async () => {
      for (const [m, path] of [
        ['get', ''],
        ['post', ''],
        ['post', '/audience'],
      ] as const)
        expect((await ask(m, path, 'support', 'mfr', { panels: ['mfr'], text })).status).toBe(403);
    });

    it('is counted first, sent once to the panels chosen, and audited without the words', async () => {
      const n = await ask('post', '/audience', 'super', 'all', { panels: ['t2o', 'mfr'] });
      expect(n.body, JSON.stringify(n.body)).toEqual({ total: 4, panels: { t2o: 2, mfr: 2 } });
      expect((await ask('post', '/audience', 'super', 'mfr', { panels: ['t2o'] })).status).toBe(403);
      const body = { clientId: 'demo-client-3', panels: ['t2o', 'mfr'], text };
      const bad = { ...body, link: { url: 'http://example.com' } };
      expect((await ask('post', '', 'super', 'all', bad)).status).toBe(400);
      expect((await ask('post', '', 'super', 'all', { ...body, text: 'Hi {name}' })).status).toBe(422);
      const r = await ask('post', '', 'super', 'all', { ...body, link: { url: 'https://example.com/' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(sc.calls.at(-1)!.body).toMatchObject({ link: { url: 'https://example.com/', label: 'Open' } });
      const row = await audit('connect.broadcast.send');
      expect(row.target_id).toBe(r.body.broadcastId);
      expect(JSON.stringify(row)).not.toContain('new games');
    });

    it('is taken back only by who works on all its panels', async () => {
      const list = await ask('get', '', 'super', 'mfr');
      expect(list.body.items[0]).toMatchObject({ panels: ['t2o', 'mfr'], mine: false });
      const id = list.body.items[0].broadcastId;
      expect((await ask('post', `/${id}/take-back`, 'super', 'mfr')).status).toBe(403);
      expect((await ask('get', `/${id}`, 'super', 'mho')).status).toBe(403);
      const r = await ask('post', `/${id}/take-back`, 'super', 'all');
      expect(r.body.status).toBe('withdrawing');
      expect((await audit('connect.broadcast.take_back')).target_id).toBe(id);
    });
  });
});

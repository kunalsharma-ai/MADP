import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SpecialEventRow, SpecialEventsView } from '@madp/contracts';
import { pick, type Occurrence } from '@madp/event-themes';
import { SHARED_BACKEND_CAPABILITIES } from '@madp/panel-contract';
import { ConnectorRegistry } from '../src/connectors/connector-registry.js';
import { SpecialEvents } from '../src/special-events/special-events.service.js';
import { startTestApp } from './helpers.js';

/**
 * Special events (contract 1.18.0, admin.event_themes) for T2O, MFR and MHO, against a stand-in for the panels' own
 * /api/v1/admin/event-themes, and a made-up holiday calendar file. The clock is simulated: nothing waits for a date.
 */
const TOKEN = 'demo-panel-admin-token-0123456789';
const BRANDS = ['t2o', 'mfr', 'mho'] as const;
interface Sent {
  on: boolean;
  version: string;
  from: string;
  to: string;
  events: Occurrence[];
}

function fakePanel() {
  const held: Record<string, Sent> = {};
  const state = { puts: [] as string[], fail: '' };
  const serve = (brand: string): Server =>
    createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (status: number, body: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        const path = new URL(req.url!, 'http://x').pathname;
        if (req.headers.authorization !== `Bearer ${TOKEN}`)
          return send(401, { status: 'error', message: 'No token' });
        if (path !== '/api/v1/admin/event-themes')
          return send(404, { status: 'error', message: 'Not found' });
        if (state.fail === brand)
          return send(400, { status: 'error', code: 'invalid_value', message: 'Not today' });
        if (req.method === 'PUT') {
          held[brand] = JSON.parse(raw);
          state.puts.push(brand);
        }
        const { events, ...h } = held[brand]!;
        return send(200, { status: 'success', data: { ...h, events: events.length } });
      });
    });
  return { servers: BRANDS.map(serve), held, state };
}

const ics = (rows: [string, string][]) =>
  `BEGIN:VCALENDAR\r\n${rows
    .map(([d, n]) => `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${d}\r\nSUMMARY:${n}\r\nEND:VEVENT`)
    .join('\r\n')}\r\nEND:VCALENDAR`;

describe('special events: the automatic calendar behind the dashboard themes', () => {
  let t: Awaited<ReturnType<typeof startTestApp>>;
  let panel: ReturnType<typeof fakePanel>;
  let service: SpecialEvents;
  let sql: pg.Client;
  let feed: (url: string) => string;
  const tok: Record<string, string> = {};
  const at = (day: string) => (service.now = () => new Date(`${day}T06:00:00Z`));
  const call = (method: 'get' | 'put' | 'post' | 'delete', path: string, token = tok.super!) =>
    request(t.server)[method](`/api/v1/special-events${path}`).set('authorization', `Bearer ${token}`);
  const offer = (brand: string, on: boolean) =>
    (t.app.get(ConnectorRegistry) as unknown as { contracts: Map<string, unknown> }).contracts.set(brand, {
      source: 'discovered',
      version: on ? '1.18.0' : '1.17.0',
      capabilities: [...SHARED_BACKEND_CAPABILITIES, ...(on ? ['admin.event_themes'] : [])],
    });
  const row = (v: SpecialEventsView, id: string) => v.events.find((e) => e.id === id) as SpecialEventRow;
  const settings = (s: object) => ({
    places: {},
    country: 'IN',
    forceEventId: null,
    pause: false,
    overrideUntil: null,
    reason: 'Trying it out',
    ...s,
  });
  /** What an adult consumer in India sees on a panel on a day. */
  const shows = (brand: string, day: string, country = 'IN') =>
    pick(panel.held[brand]!.events, day, { audience: 'consumer', country })?.main?.id;

  beforeAll(async () => {
    panel = fakePanel();
    await Promise.all(
      panel.servers.map((s) => new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()))),
    );
    t = await startTestApp(
      Object.fromEntries(
        BRANDS.flatMap((b, i) => [
          [
            `${b.toUpperCase()}_API_BASE_URL`,
            `http://127.0.0.1:${(panel.servers[i]!.address() as AddressInfo).port}`,
          ],
          [`${b.toUpperCase()}_API_TOKEN`, TOKEN],
        ]),
      ),
    );
    service = t.app.get(SpecialEvents);
    service.fetchText = async (url) => feed(url);
    sql = new pg.Client({ connectionString: t.dbUrl });
    await sql.connect();
    tok.super = (await t.adminToken('super_admin', 'events.super@example.invalid')).token;
    tok.support = (await t.adminToken('support_agent', 'events.support@example.invalid')).token;
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
    await t?.stop();
    for (const s of panel?.servers ?? []) s.close();
  });
  beforeEach(async () => {
    await sql.query('truncate special_event, special_event_date, special_event_setting, special_event_run');
    for (const b of BRANDS) offer(b, true);
    panel.state.puts = [];
    panel.state.fail = '';
    feed = () => ics([['20270815', 'Independence Day']]);
    at('2026-12-28');
  });

  it('sends the calendar to all three panels by itself, once, and again when the date moves on', async () => {
    await service.tick();
    expect(panel.state.puts.sort()).toEqual(['mfr', 'mho', 't2o']);
    for (const b of BRANDS) {
      expect(panel.held[b]).toMatchObject({ on: true, from: '2026-12-27' });
      expect(panel.held[b]!.events.length).toBeGreaterThan(80);
      expect(panel.held[b]!.events.length).toBeLessThanOrEqual(1500);
      expect(shows(b, '2026-12-31')).toBe('new-years-eve');
      expect(shows(b, '2027-01-01')).toBe('new-years-day');
      // A week ahead of Republic Day the theme is already on; the panel needs nothing more from MADP.
      expect(shows(b, '2027-01-20')).toBe('india-republic-day');
    }
    await service.tick();
    expect(panel.state.puts).toHaveLength(3);
    at('2026-12-29');
    await service.tick();
    expect(panel.state.puts).toHaveLength(6);
  });

  it('works out what is on, coming and over for any simulated day', async () => {
    at('2027-10-25');
    const v: SpecialEventsView = (await call('get', '').expect(200)).body;
    expect(row(v, 'diwali')).toMatchObject({
      status: 'active',
      next: { start: '2027-10-29', from: '2027-10-22', dateFrom: 'rule' },
    });
    expect(row(v, 'christmas')).toMatchObject({ status: 'upcoming', next: { start: '2027-12-25' } });
    expect(v.canEdit).toBe(true);
    expect(v.events.length).toBeGreaterThan(260);
  });

  it('corrects moon-based dates from the holiday calendar, and an admin date beats it', async () => {
    const eid = row((await call('get', '').expect(200)).body, 'eid-al-fitr').next!;
    const moved = new Date(Date.parse(eid.start) + 86_400_000).toISOString().slice(0, 10);
    feed = (url) =>
      url.includes('indian')
        ? ics([[moved.replaceAll('-', ''), 'Ramzan Id/Eid-ul-Fitar (tentative)']])
        : ics([['20270101', "New Year's Day"]]);
    await service.tick();
    let v: SpecialEventsView = (await call('get', '')).body;
    expect(row(v, 'eid-al-fitr').next).toMatchObject({ key: eid.key, start: moved, dateFrom: 'calendar' });
    expect(v.calendars.every((c) => c.ok)).toBe(true);
    const own = new Date(Date.parse(eid.start) - 86_400_000).toISOString().slice(0, 10);
    v = (
      await call('put', '/eid-al-fitr')
        .send({ enabled: true, boost: 0, date: { key: eid.key, day: own }, reason: 'Moon seen early' })
        .expect(200)
    ).body;
    expect(row(v, 'eid-al-fitr').next).toMatchObject({ start: own, dateFrom: 'admin' });
    // Taking the admin date away brings the calendar's back.
    v = (
      await call('put', '/eid-al-fitr')
        .send({ enabled: true, boost: 0, date: { key: eid.key, day: null }, reason: 'Undo' })
        .expect(200)
    ).body;
    expect(row(v, 'eid-al-fitr').next).toMatchObject({ start: moved, dateFrom: 'calendar' });
  });

  it('keeps the computed dates and raises an alert when a calendar cannot be read, or says something odd', async () => {
    const start = row((await call('get', '')).body, 'holi').next!.start;
    feed = (url) => {
      if (!url.includes('indian')) throw new Error('No answer');
      return ics([
        [new Date(Date.parse(start) + 9 * 86_400_000).toISOString().slice(0, 10).replaceAll('-', ''), 'Holi'],
      ]);
    };
    await service.tick();
    const v: SpecialEventsView = (await call('get', '')).body;
    expect(row(v, 'holi').next!.start).toBe(start);
    expect(v.alerts.join(' ')).toContain('could not be read');
    expect(v.alerts.join(' ')).toContain('Please check a date. Holi');
    expect(v.calendars.filter((c) => !c.ok)).toHaveLength(4);
    feed = () => '<html>Sorry</html>';
    await service.tick(true);
    expect((await call('get', '')).body.calendars.every((c: { ok: boolean }) => !c.ok)).toBe(true);
  });

  it('switching an event off, pausing and forcing all reach the panels at once', async () => {
    await service.tick();
    await call('put', '/new-years-eve')
      .send({ enabled: false, boost: 0, reason: 'Not this year' })
      .expect(200);
    for (const b of BRANDS) expect(shows(b, '2026-12-31')).not.toBe('new-years-eve');

    await call('put', '/settings')
      .send(settings({ forceEventId: 'diwali', overrideUntil: '2026-12-30' }))
      .expect(200);
    for (const b of BRANDS) {
      expect(shows(b, '2026-12-29', 'US')).toBe('diwali');
      expect(shows(b, '2026-12-31')).not.toBe('diwali');
    }
    await call('put', '/settings')
      .send(settings({ pause: true, overrideUntil: '2026-12-31' }))
      .expect(200);
    for (const b of BRANDS) {
      expect(shows(b, '2026-12-31')).toBeUndefined();
      expect(shows(b, '2027-01-01')).toBe('new-years-day');
    }
    // The pause ends by itself.
    at('2027-01-01');
    expect((await call('get', '')).body.settings).toMatchObject({ pause: false, overrideUntil: null });

    await call('put', '/settings')
      .send(settings({ places: { mho: false } }))
      .expect(200);
    expect(panel.held.mho).toMatchObject({ on: false, events: [] });
    expect(panel.held.t2o!.on).toBe(true);
    const { rows } = await sql.query(
      "select count(*)::int n from audit_event where action like 'special_events.%' and reason is not null",
    );
    expect(rows[0].n).toBeGreaterThanOrEqual(4);
  });

  it('an event added in MADP gets its own design and is on every dashboard on its day', async () => {
    const add = {
      name: 'Panel Birthday',
      category: 'community',
      level: 1,
      tone: 'celebration',
      rule: { k: 'fixed', m: 3, d: 9 },
      days: 1,
      countries: [],
      audiences: [],
      cultural: false,
      greeting: 'Our panel turns one',
      message: 'Thank you for a year of opinions.',
      reason: 'First birthday',
    };
    const v: SpecialEventsView = (await call('post', '').send(add).expect(201)).body;
    const mine = row(v, 'own-panel-birthday');
    expect(mine).toMatchObject({
      own: true,
      status: 'upcoming',
      next: { start: '2027-03-09', from: '2027-03-02' },
    });
    expect(mine.theme.pal).toHaveLength(4);
    expect(mine.theme.layers.length).toBeGreaterThan(0);
    for (const b of BRANDS) expect(shows(b, '2027-03-09')).toBe('own-panel-birthday');
    await call('post', '')
      .send({ ...add, greeting: '<b>Hi</b>' })
      .expect(400);
    await call('post', '')
      .send({ ...add, rule: { k: 'once', day: '2027-02-30' } })
      .expect(400);
    await call('delete', '/diwali').expect(404);
    await call('delete', '/own-panel-birthday').expect(200);
    for (const b of BRANDS) expect(shows(b, '2027-03-09')).not.toBe('own-panel-birthday');
  });

  it('waits after a panel refused, says so, and does not call a panel without the new version', async () => {
    offer('mfr', false);
    panel.state.fail = 'mho';
    await service.tick();
    await service.tick();
    expect(panel.state.puts).toEqual(['t2o']);
    const v: SpecialEventsView = (await call('get', '')).body;
    expect(v.places.map((p) => [p.place, p.ready, p.upToDate])).toEqual(
      expect.arrayContaining([
        ['t2o', true, true],
        ['mfr', false, false],
        ['mho', true, false],
      ]),
    );
    expect(v.alerts.join(' ')).toMatch(/MFR can't show event themes yet[\s\S]*MHO did not take/);
    panel.state.fail = '';
    service.now = () => new Date('2026-12-28T06:31:00Z');
    await service.tick();
    expect(panel.state.puts).toEqual(['t2o', 'mho']);
  });

  it('dresses the console, and only content managers can change anything', async () => {
    const c = (await call('get', '/console', tok.support).expect(200)).body;
    expect(c).toMatchObject({ on: true, country: 'IN' });
    expect(c.events.some((e: Occurrence) => e.id === 'new-years-eve')).toBe(true);
    expect((await call('get', '', tok.support).expect(200)).body.canEdit).toBe(false);
    await call('put', '/settings', tok.support).send(settings({})).expect(403);
    await call('post', '/sync', tok.support).expect(403);
    await call('put', '/settings')
      .send(settings({ pause: true }))
      .expect(400);
    await call('put', '/settings')
      .send(settings({ forceEventId: 'nope', overrideUntil: '2026-12-30' }))
      .expect(400);
    await call('get', '/calendar?from=2027-01-01').expect(200);
    await call('get', '/calendar?from=2027-01-01&to=2040-01-01').expect(400);
    await request(t.server).get('/api/v1/special-events').expect(401);
  });
});

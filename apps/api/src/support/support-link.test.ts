import { describe, expect, it } from 'vitest';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { matchOperation } from '@madp/panel-contract';
import { SupportLinker } from './support-link.js';

/**
 * The help desk link over the panel token (contract 1.8.0, `admin.support.link`): MADP makes the key when there is
 * none, keeps the one that exists, sends the link only when the panel's answer differs, and never needs anything in the
 * panel server's environment. Fakes stand in for the settings store, the registry and the panel.
 */
function rig(
  o: { mode?: 'live' | 'demo'; offers?: boolean; key?: string | null; panel?: Record<string, unknown> } = {},
) {
  const settings = new Map<string, { value: unknown; secret: string | null }>();
  if (o.key) settings.set('intake.t2o', { value: { createdAt: '2026-12-03T00:00:00Z' }, secret: o.key });
  let panelState: Record<string, unknown> = o.panel ?? {
    linked: false,
    source: null,
    madp_url: null,
    panel_code: null,
    key_last4: null,
    linked_at: null,
  };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const audits: { action: string; actorType: string }[] = [];
  const store = {
    panels: { codes: () => ['t2o'] },
    setting: async (k: string) => ({ ...(settings.get(k) ?? { value: null, secret: null }), version: 1 }),
    saveSetting: async (k: string, value: unknown, _a: string | null, secret?: string | null) => {
      const prev = settings.get(k);
      settings.set(k, { value, secret: secret === undefined ? (prev?.secret ?? null) : secret });
    },
  };
  const panelAdmin = {
    offers: () => o.offers ?? true,
    call: async (
      _p: string,
      _a: string,
      method: string,
      path: string,
      _q?: unknown,
      body?: Record<string, string>,
    ) => {
      calls.push({ method, path, body });
      if (method === 'PUT')
        panelState = {
          linked: true,
          source: 'madp',
          madp_url: body!.madp_url,
          panel_code: body!.panel_code,
          key_last4: body!.key!.slice(-4),
          linked_at: '2026-12-05T09:00:00Z',
        };
      return panelState;
    },
  };
  const linker = new SupportLinker(
    { ADMIN_ORIGIN: 'https://madp.example.com' } as never,
    store as never,
    { get: () => ({ dataMode: o.mode ?? 'live' }) } as never,
    panelAdmin as never,
    { record: async (e: { action: string; actorType: string }) => void audits.push(e) } as never,
  );
  return { linker, settings, calls, audits };
}

describe('help desk link over the panel token', () => {
  it('is a route of the contract', () => {
    expect(matchOperation('GET', R.supportLink)?.op.capability).toBe('admin.support.link');
    expect(matchOperation('PUT', R.supportLink)?.op.capability).toBe('admin.support.link');
  });

  it('makes the key itself and sends address, panel code and key to a panel that has none', async () => {
    const { linker, settings, calls, audits } = rig();
    const s = await linker.check('t2o');
    const key = settings.get('intake.t2o')!.secret!;
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT']);
    expect(calls[1]!.body).toEqual({ madp_url: 'https://madp.example.com', panel_code: 't2o', key });
    expect(s).toMatchObject({
      state: 'linked',
      madpUrl: 'https://madp.example.com',
      keyLast4: key.slice(-4),
    });
    expect(audits.map((a) => [a.action, a.actorType])).toEqual([['support.intake_link.push', 'system']]);
    expect(settings.get('link.t2o')!.value).toMatchObject({ state: 'linked' });
    // the next check sees the same link and sends nothing
    calls.length = 0;
    expect((await linker.check('t2o')).state).toBe('linked');
    expect(calls.map((c) => c.method)).toEqual(['GET']);
  });

  it('keeps a key that already exists, so a panel still using the old .env key agrees with the link', async () => {
    const old = 'a'.repeat(60) + 'beef';
    const { linker, calls } = rig({
      key: old,
      panel: {
        linked: true,
        source: 'env',
        madp_url: 'https://madp.example.com',
        panel_code: 't2o',
        key_last4: 'beef',
      },
    });
    expect((await linker.check('t2o')).keyLast4).toBe('beef');
    // the panel used its environment: MADP moves it onto the link, with the same key
    expect(calls[1]).toMatchObject({ method: 'PUT', body: { key: old } });
  });

  it('sends the link again when the key or the address differs', async () => {
    const { linker, calls } = rig({
      key: 'b'.repeat(64),
      panel: {
        linked: true,
        source: 'madp',
        madp_url: 'https://old.example.com',
        panel_code: 't2o',
        key_last4: 'bbbb',
      },
    });
    await linker.check('t2o');
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT']);
  });

  it('sends nothing for a DEMO panel or a panel on an older image, and says what to do', async () => {
    const demo = rig({ mode: 'demo' });
    expect((await demo.linker.check('t2o')).state).toBe('demo');
    expect(demo.calls).toEqual([]);
    expect(demo.settings.has('intake.t2o')).toBe(false);
    const old = rig({ offers: false });
    const s = await old.linker.check('t2o');
    expect(s.state).toBe('not_offered');
    expect(s.detail).toContain('Check contract');
    expect(old.calls).toEqual([]);
  });

  it('a panel that is down is an error with the reason, never a throw', async () => {
    const { linker } = rig();
    (linker as unknown as { panelAdmin: { call: () => Promise<never> } }).panelAdmin.call = async () => {
      throw new Error('No answer within 5 s');
    };
    const s = await linker.check('t2o');
    expect(s).toMatchObject({ state: 'error', detail: 'No answer within 5 s' });
  });
});

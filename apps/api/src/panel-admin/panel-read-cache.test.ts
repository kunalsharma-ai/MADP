import { BadGatewayException, GatewayTimeoutException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PanelAdminService } from './panel-admin.service.js';

function service() {
  const svc = new PanelAdminService({} as never, {} as never);
  const call = vi.fn();
  (svc as unknown as { call: typeof call }).call = call;
  return { svc, call };
}

describe('PanelAdminService.cachedRead', () => {
  it('sends one panel read for callers that ask at the same time (member card + ledger check)', async () => {
    const { svc, call } = service();
    let release!: (v: unknown) => void;
    call.mockReturnValueOnce(new Promise((r) => (release = r)));
    const a = svc.cachedRead('mfr', 'admin-1', '/api/v1/admin/members/m1', { full: 1 });
    const b = svc.cachedRead('mfr', 'admin-2', '/api/v1/admin/members/m1', { full: 1 });
    release({ id: 'm1' });
    expect(await a).toEqual({ data: { id: 'm1' } });
    expect(await b).toEqual({ data: { id: 'm1' } });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('serves the last good copy with staleSince when the panel times out', async () => {
    const { svc, call } = service();
    call.mockResolvedValueOnce({ id: 'm1', status: 'active' });
    await svc.cachedRead('mho', 'a', '/m1', undefined, { freshMs: 0 });
    call.mockRejectedValueOnce(new GatewayTimeoutException('slow'));
    const r = await svc.cachedRead('mho', 'a', '/m1', undefined, { freshMs: 0 });
    expect(r.data).toEqual({ id: 'm1', status: 'active' });
    expect(r.staleSince).toMatch(/^\d{4}-/);
    call.mockRejectedValueOnce(new BadGatewayException('down'));
    expect((await svc.cachedRead('mho', 'a', '/m1', undefined, { freshMs: 0 })).staleSince).toBeDefined();
  });

  it('never hides other errors, and never serves an old copy when staleMs is 0', async () => {
    const { svc, call } = service();
    call.mockResolvedValueOnce({ entries: [] });
    await svc.cachedRead('t2o', 'a', '/ledger', undefined, { freshMs: 0, staleMs: 0 });
    call.mockRejectedValueOnce(new GatewayTimeoutException('slow'));
    await expect(
      svc.cachedRead('t2o', 'a', '/ledger', undefined, { freshMs: 0, staleMs: 0 }),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);
    call.mockResolvedValueOnce({ id: 'x' });
    await svc.cachedRead('t2o', 'a', '/x', undefined, { freshMs: 0 });
    call.mockRejectedValueOnce(new NotFoundException('gone'));
    await expect(svc.cachedRead('t2o', 'a', '/x', undefined, { freshMs: 0 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

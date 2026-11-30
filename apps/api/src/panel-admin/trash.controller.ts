import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  MemberDeleteChange,
  TRASH_KINDS,
  TrashKind,
  TrashQuery,
  type BrandSelection,
  type PanelCode,
  type Permission,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelAdminService } from './panel-admin.service.js';

const Id = z.string().regex(/^[a-f0-9]{24}$/i, 'an id');
type Step = 'delete' | 'restore' | 'purge';
interface TrashRow {
  kind: TrashKind;
  id: string;
  label: string;
  deletedAt: string | null;
  restoreUntil: string | null;
  deletedBy: string | null;
  reason: string | null;
}

/**
 * The Archive of console content (Kunal, 30 Nov 2026; contract 1.3.0, admin.trash) for the brand picked at the top.
 * Each kind needs the permission that manages it (audiences need segments.manage, surveys surveys.manage, ...); the
 * list shows only the kinds the admin may manage. The panel refuses what must stay (a live survey, a sent message, a
 * drawn draw) and a permanent delete by the admin who deleted (four eyes). Every step has a reason and an audit entry.
 */
@Controller('panel/trash')
@BrandScoped()
export class TrashController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
  ) {}

  private allowed(p: Principal, brand: PanelCode, kind: TrashKind) {
    return hasOn(p, brand, [TRASH_KINDS[kind].permission as Permission]);
  }

  @RequirePermissions()
  @Get()
  async list(
    @Query(new ZodPipe(TrashQuery)) q: TrashQuery,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    const brand = b as PanelCode;
    const kinds = TrashKind.options.filter((k) => this.allowed(p, brand, k));
    if (q.kind && !kinds.includes(q.kind))
      throw new ForbiddenException(`Needs ${TRASH_KINDS[q.kind].permission}`);
    if (!kinds.length) return { items: [], kinds: [] };
    const rows = await this.panel.call<TrashRow[]>(
      brand,
      p.id,
      'GET',
      R.trash,
      q.kind ? { kind: q.kind } : undefined,
    );
    return { items: rows.filter((r) => kinds.includes(r.kind)), kinds };
  }

  @RequirePermissions()
  @Post(':kind/:id/:step')
  async step(
    @Param('kind', new ZodPipe(TrashKind)) kind: TrashKind,
    @Param('id', new ZodPipe(Id)) id: string,
    @Param('step', new ZodPipe(z.enum(['delete', 'restore', 'purge']))) step: Step,
    @Body(new ZodPipe(MemberDeleteChange)) body: MemberDeleteChange,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    if (!this.allowed(p, brand, kind)) {
      await this.audit.record({
        ...AuditService.fromRequest(req),
        action: 'authz.denied',
        outcome: 'denied',
        panel: brand,
        targetType: kind,
        targetId: id,
        metadata: { missing: [TRASH_KINDS[kind].permission] },
      });
      throw new ForbiddenException(`Needs ${TRASH_KINDS[kind].permission}`);
    }
    const route =
      step === 'delete'
        ? R.trashDelete(kind, id)
        : step === 'restore'
          ? R.trashRestore(kind, id)
          : R.trashPurge(kind, id);
    const r = await this.panel.call<{
      before: Record<string, unknown>;
      after: Record<string, unknown>;
      label: string | null;
    }>(brand, p.id, 'POST', route, undefined, { reason: body.reason });
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: `${kind}.${step}`,
      panel: brand,
      targetType: kind,
      targetId: id,
      before: r.before,
      after: r.after,
      reason: body.reason,
      metadata: { label: r.label },
    });
    return r;
  }
}

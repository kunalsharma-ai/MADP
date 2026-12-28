import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import type { ApiEnv } from '@madp/config';
import {
  DOWNLOAD_LINK_HOURS,
  DOWNLOAD_PENDING_DAYS,
  DOWNLOAD_REASON_HEADER,
  DownloadReason,
  type BrandSelection,
  type DataMode,
  type DownloadAlerts,
  type DownloadDecision,
  type DownloadList,
  type DownloadRequestView,
  type DownloadRequested,
  type DownloadState,
  type Permission,
} from '@madp/contracts';
import { API_ENV } from '../common/tokens.js';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { FieldCrypto } from '../crypto/field-crypto.js';
import { Database } from '../db/database.js';
import { adminUsers, downloadRequests } from '../db/schema.js';

const HOUR = 3_600_000;
const SWEEP_EVERY_MS = 10 * 60_000;
const MAX_BYTES = 60 * 1024 * 1024;

/** What the export's own audit entry says; written when the file is really handed over. */
export interface ExportAudit {
  action: string;
  targetType?: string;
  targetId?: string | null;
  metadata: Record<string, unknown>;
}
export interface DownloadFile {
  brand: BrandSelection;
  dataMode: DataMode;
  title: string;
  name: string;
  contentType: string;
  format: string;
  body: Buffer | string;
  rows?: number | null;
  columns?: string[];
  scope?: string | null;
  pii: boolean;
  /** Permissions the admin must still hold on the brand when they download it. */
  needs: Permission[];
  audit: ExportAudit;
}

type Row = typeof downloadRequests.$inferSelect;
/** Everything but the file itself, so a list never loads it. */
const { fileEnc: _file, ...META } = {
  fileEnc: downloadRequests.fileEnc,
  id: downloadRequests.id,
  dataMode: downloadRequests.dataMode,
  brand: downloadRequests.brand,
  title: downloadRequests.title,
  fileName: downloadRequests.fileName,
  format: downloadRequests.format,
  sizeBytes: downloadRequests.sizeBytes,
  rows: downloadRequests.rows,
  columns: downloadRequests.columns,
  scope: downloadRequests.scope,
  pii: downloadRequests.pii,
  reason: downloadRequests.reason,
  state: downloadRequests.state,
  requestedBy: downloadRequests.requestedBy,
  requestedAt: downloadRequests.requestedAt,
  decidedBy: downloadRequests.decidedBy,
  decidedAt: downloadRequests.decidedAt,
  decisionNote: downloadRequests.decisionNote,
  expiresAt: downloadRequests.expiresAt,
  downloadedAt: downloadRequests.downloadedAt,
};
type Meta = Pick<Row, keyof typeof META>;

/** The reason header every export route needs. Read it before making the file. */
export function downloadReason(req: Request): string {
  let raw = '';
  try {
    raw = decodeURIComponent(String(req.headers[DOWNLOAD_REASON_HEADER] ?? ''));
  } catch {
    // not URI-encoded: treated as missing
  }
  const r = DownloadReason.safeParse(raw);
  if (!r.success)
    throw new BadRequestException({
      code: 'reason_required',
      message: 'Say why you need this file, in at least 5 characters',
    });
  return r.data;
}

/**
 * Four-eyes downloads (28 Dec 2026). Every export route hands its finished file to `submit`, which keeps it encrypted
 * and answers "requested"; no route sends a file by itself. A different admin with export.approve on the brand
 * decides. The admin who asked downloads it once within 24 hours, and the stored file is erased with that download, a
 * rejection or the expiry. The file is a snapshot, so what was approved is exactly what is downloaded.
 */
@Injectable()
export class DownloadApprovals implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly database: Database,
    private readonly crypto: FieldCrypto,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.database.db;
  }

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.sweep().catch(() => undefined), SWEEP_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async submit(p: Principal, req: Request, reason: string, f: DownloadFile): Promise<DownloadRequested> {
    const body = Buffer.isBuffer(f.body) ? f.body : Buffer.from(f.body, 'utf8');
    if (body.length > MAX_BYTES)
      throw new BadRequestException('This file is too large. Narrow the filters and try again.');
    const [row] = await this.db
      .insert(downloadRequests)
      .values({
        dataMode: f.dataMode,
        brand: f.brand,
        title: f.title.slice(0, 200),
        fileName: f.name,
        contentType: f.contentType,
        format: f.format,
        sizeBytes: body.length,
        rows: f.rows ?? null,
        columns: f.columns ?? [],
        scope: f.scope ?? null,
        pii: f.pii,
        needs: f.needs,
        audit: f.audit,
        fileEnc: this.crypto.encrypt(body.toString('base64')),
        reason,
        requestedBy: p.id,
      })
      .returning({ id: downloadRequests.id, title: downloadRequests.title });
    await this.record(req, f.brand, 'download.requested', row!.id, {
      reason,
      metadata: { export: f.audit.action, target: f.audit.targetId ?? null, ...f.audit.metadata, pii: f.pii },
    });
    return { requested: true, id: row!.id, title: row!.title };
  }

  private record(
    req: Request,
    brand: string,
    action: string,
    id: string,
    extra: { reason?: string | null; metadata?: Record<string, unknown>; outcome?: 'success' | 'denied' },
  ) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      panel: brand === 'all' ? null : brand,
      action,
      targetType: 'download_request',
      targetId: id,
      ...extra,
    });
  }

  /** Closes what ran out of time and erases its file. */
  async sweep(now = new Date()): Promise<number> {
    const r = await this.db
      .update(downloadRequests)
      .set({ state: 'expired', fileEnc: null })
      .where(
        or(
          and(
            eq(downloadRequests.state, 'pending'),
            lt(downloadRequests.requestedAt, new Date(now.getTime() - DOWNLOAD_PENDING_DAYS * 24 * HOUR)),
          ),
          and(eq(downloadRequests.state, 'approved'), lt(downloadRequests.expiresAt, now)),
        ),
      )
      .returning({ id: downloadRequests.id });
    return r.length;
  }

  private canDecide(p: Principal, r: Pick<Row, 'brand' | 'requestedBy' | 'state'>) {
    return r.state === 'pending' && r.requestedBy !== p.id && this.approves(p, r.brand);
  }
  private approves(p: Principal, brand: string) {
    return hasOn(p, brand as BrandSelection, ['export.approve']);
  }

  private async rows(where: ReturnType<typeof eq>, limit: number): Promise<Meta[]> {
    return this.db
      .select(META)
      .from(downloadRequests)
      .where(where)
      .orderBy(desc(downloadRequests.requestedAt))
      .limit(limit);
  }

  async list(p: Principal): Promise<DownloadList> {
    await this.sweep();
    const canApprove =
      p.permissions.includes('export.approve') ||
      Object.values(p.brandPermissions).some((l) => l?.includes('export.approve'));
    const [mine, pending, others, admins] = await Promise.all([
      this.rows(eq(downloadRequests.requestedBy, p.id), 100),
      canApprove ? this.rows(eq(downloadRequests.state, 'pending'), 500) : [],
      canApprove
        ? this.rows(
            sql`${downloadRequests.state} <> 'pending' and ${downloadRequests.requestedBy} is distinct from ${p.id}`,
            200,
          )
        : [],
      this.db.select({ id: adminUsers.id, name: adminUsers.displayName }).from(adminUsers),
    ]);
    const names = new Map(admins.map((a) => [a.id, a.name]));
    const view = (r: Meta): DownloadRequestView => ({
      id: r.id,
      brand: r.brand as BrandSelection,
      dataMode: r.dataMode,
      title: r.title,
      fileName: r.fileName,
      format: r.format,
      sizeBytes: r.sizeBytes,
      rows: r.rows,
      columns: r.columns,
      scope: r.scope,
      pii: r.pii,
      reason: r.reason,
      state: r.state as DownloadState,
      requestedBy: r.requestedBy ? (names.get(r.requestedBy) ?? null) : null,
      requestedAt: r.requestedAt.toISOString(),
      decidedBy: r.decidedBy ? (names.get(r.decidedBy) ?? null) : null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      downloadedAt: r.downloadedAt?.toISOString() ?? null,
      mine: r.requestedBy === p.id,
      canDecide: this.canDecide(p, r),
    });
    return {
      waiting: pending.filter((r) => this.canDecide(p, r)).map(view),
      mine: mine.map(view),
      history: others.filter((r) => this.approves(p, r.brand)).map(view),
      canApprove,
    };
  }

  /** For the icon in the header: requests waiting for this admin, and their own approved files not downloaded yet. */
  async alerts(p: Principal): Promise<DownloadAlerts> {
    const rows = await this.db
      .select({
        brand: downloadRequests.brand,
        state: downloadRequests.state,
        requestedBy: downloadRequests.requestedBy,
      })
      .from(downloadRequests)
      .where(
        sql`(${downloadRequests.state} = 'pending' and ${downloadRequests.requestedAt} > now() - make_interval(days => ${DOWNLOAD_PENDING_DAYS}))
          or (${downloadRequests.state} = 'approved' and ${downloadRequests.expiresAt} > now())`,
      );
    return {
      waiting: rows.filter((r) => this.canDecide(p, r)).length,
      ready: rows.filter((r) => r.state === 'approved' && r.requestedBy === p.id).length,
    };
  }

  private async load(id: string): Promise<Row> {
    await this.sweep();
    const [r] = await this.db.select().from(downloadRequests).where(eq(downloadRequests.id, id));
    if (!r) throw new NotFoundException('No such download request');
    return r;
  }

  async decide(p: Principal, req: Request, id: string, d: DownloadDecision) {
    const r = await this.load(id);
    if (!this.approves(p, r.brand)) {
      await this.record(req, r.brand, 'authz.denied', id, {
        outcome: 'denied',
        metadata: { missing: ['export.approve'] },
      });
      throw new ForbiddenException('Approving downloads needs the "approve downloads" permission on this brand');
    }
    if (r.requestedBy === p.id)
      throw new ConflictException({
        code: 'four_eyes',
        message: 'You asked for this download. A second admin must decide it.',
      });
    const approve = d.decision === 'approve';
    const now = new Date();
    const done = await this.db
      .update(downloadRequests)
      .set({
        state: approve ? 'approved' : 'rejected',
        decidedBy: p.id,
        decidedAt: now,
        decisionNote: d.note || null,
        ...(approve
          ? { expiresAt: new Date(now.getTime() + DOWNLOAD_LINK_HOURS * HOUR) }
          : { fileEnc: null }),
      })
      .where(and(eq(downloadRequests.id, id), eq(downloadRequests.state, 'pending')))
      .returning({ expiresAt: downloadRequests.expiresAt });
    if (!done.length)
      throw new ConflictException({ code: 'not_pending', message: 'This request is already closed' });
    await this.record(req, r.brand, approve ? 'download.approved' : 'download.rejected', id, {
      reason: d.note || null,
      metadata: { title: r.title, requestedBy: r.requestedBy, rows: r.rows, pii: r.pii },
    });
    return { id, state: approve ? 'approved' : 'rejected', expiresAt: done[0]!.expiresAt?.toISOString() ?? null };
  }

  /** The file, once. Only for the admin who asked, who must still hold the permissions the export needs. */
  async take(p: Principal, req: Request, id: string) {
    const r = await this.load(id);
    // another admin's request looks the same as a missing one
    if (r.requestedBy !== p.id) throw new NotFoundException('No such download request');
    if (r.state === 'pending')
      throw new ConflictException({ code: 'not_approved', message: 'A second admin has not approved this yet' });
    if (r.state !== 'approved')
      throw new GoneException({
        code: r.state,
        message:
          r.state === 'downloaded'
            ? 'This file was already downloaded. Ask again for a new one.'
            : r.state === 'rejected'
              ? 'This download was rejected'
              : 'This download has expired. Ask again for a new one.',
      });
    if (!hasOn(p, r.brand as BrandSelection, r.needs as Permission[])) {
      await this.record(req, r.brand, 'authz.denied', id, { outcome: 'denied', metadata: { missing: r.needs } });
      throw new ForbiddenException('You no longer have the permission this download needs');
    }
    // decrypted first, so a key problem doesn't use up the one download
    const body = Buffer.from(this.crypto.decrypt(r.fileEnc) ?? '', 'base64');
    const now = new Date();
    const got = await this.db
      .update(downloadRequests)
      .set({ state: 'downloaded', downloadedAt: now, fileEnc: null })
      .where(and(eq(downloadRequests.id, id), eq(downloadRequests.state, 'approved')))
      .returning({ id: downloadRequests.id });
    if (!got.length) throw new GoneException({ code: 'downloaded', message: 'This file was already downloaded' });
    const a = r.audit as ExportAudit;
    await this.audit.record({
      ...AuditService.fromRequest(req),
      panel: r.brand === 'all' ? null : r.brand,
      action: a.action,
      ...(a.targetType ? { targetType: a.targetType } : {}),
      ...(a.targetId ? { targetId: a.targetId } : {}),
      reason: r.reason,
      metadata: { ...a.metadata, downloadRequestId: id, approvedBy: r.decidedBy },
    });
    return { name: r.fileName, contentType: r.contentType, body };
  }
}

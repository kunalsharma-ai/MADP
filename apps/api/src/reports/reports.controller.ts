import { Controller, Get, HttpCode, NotFoundException, Param, Query, Req } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { ReportExportQuery, ReportKey, ReportParams, type BrandSelection } from '@madp/contracts';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AudienceService } from '../audience/audience.service.js';
import { ReportsService } from './reports.service.js';
import { writeReport } from './export-writer.js';
import { CONTENT_TYPE } from '../exports/writers.js';
import { DownloadApprovals, downloadReason } from '../exports/download-approvals.js';
import { PanelDirectory } from '../panels/panel-directory.js';

const key = (k: string) => {
  const r = ReportKey.safeParse(k);
  if (!r.success) throw new NotFoundException('No such report');
  return r.data;
};

/**
 * Reports, analytics and exports (screens 23 and 29). Works in the brand picked in the brand switcher, or every
 * brand side by side. Each report also needs its own permission; downloads need export.read, wait for a second admin and are audited.
 */
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly panelDirectory: PanelDirectory,
    private readonly reports: ReportsService,
    private readonly audience: AudienceService,
    private readonly downloads: DownloadApprovals,
  ) {}

  @RequirePermissions('reports.read')
  @BrandScoped({ allowAll: true })
  @Get()
  catalogue(@CurrentPrincipal() p: Principal, @CurrentBrand() brand: BrandSelection) {
    return { reports: this.reports.catalogue(this.held(p, brand)) };
  }

  @RequirePermissions('reports.read')
  @BrandScoped({ allowAll: true })
  @Get(':key')
  run(
    @Param('key') k: string,
    @Query(new ZodPipe(ReportParams)) q: ReportParams,
    @CurrentPrincipal() p: Principal,
    @CurrentBrand() brand: BrandSelection,
  ) {
    return this.reports.run(
      this.audience.defaultMode(),
      key(k),
      this.panelDirectory.forBrand(brand, q.panel),
      q,
      this.held(p, brand),
      p.id,
    );
  }

  @RequirePermissions('reports.read', 'export.read')
  @BrandScoped({ allowAll: true })
  @Get(':key/export')
  @HttpCode(202)
  async export(
    @Param('key') k: string,
    @Query(new ZodPipe(ReportParams)) q: ReportParams,
    @Query(new ZodPipe(ReportExportQuery)) e: ReportExportQuery,
    @CurrentPrincipal() p: Principal,
    @CurrentBrand() brand: BrandSelection,
    @Req() req: Request,
  ) {
    const rk = key(k);
    const held = this.held(p, brand);
    if (this.reports.def(rk).pii && !held.includes('export.pii'))
      throw new ForbiddenException('This export holds personal data and needs export.pii');
    const reason = downloadReason(req);
    const r = await this.reports.run(
      this.audience.defaultMode(),
      rk,
      this.panelDirectory.forBrand(brand, q.panel),
      q,
      held,
      p.id,
    );
    const { pii } = this.reports.def(rk);
    return this.downloads.submit(p, req, reason, {
      brand,
      dataMode: r.dataMode,
      title: r.title,
      name: `madp-${rk}-${brand}${r.dataMode === 'demo' ? '-DEMO' : ''}-${r.generatedAt.slice(0, 10)}.${e.format}`,
      contentType: CONTENT_TYPE[e.format],
      format: e.format,
      body: await writeReport(r, brand, e.format),
      rows: r.rows.length,
      columns: r.columns.map((c) => c.label),
      pii: !!pii,
      needs: ['reports.read', 'export.read', ...(pii ? (['export.pii'] as const) : [])],
      audit: {
        action: 'report.exported',
        targetType: 'report',
        targetId: rk,
        metadata: {
          format: e.format,
          rows: r.rows.length,
          panel: q.panel ?? null,
          brand,
          period: r.period,
          dataMode: r.dataMode,
        },
      },
    });
  }

  /** Permissions held in the selected brand (every brand for `all`). */
  private held(p: Principal, brand: BrandSelection) {
    return brand === 'all' ? p.permissions : (p.brandPermissions[brand] ?? []);
  }
}

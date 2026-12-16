import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import {
  SITE_VIDEOS_KEY,
  SITE_VIDEOS_TITLE,
  SiteVideosSave,
  readSiteVideosBody,
  siteVideoView,
  siteVideosBody,
  type BrandSelection,
  type PanelCode,
  type SiteVideosView,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuditService } from '../audit/audit.service.js';
import { PanelAdminService } from './panel-admin.service.js';

type PageSummary = {
  id: string;
  key: string;
  lang: string;
  version?: number;
  live: { publishedAt?: string } | null;
};
type PageFull = PageSummary & { live: { body?: unknown[]; publishedAt?: string } | null };

/**
 * Site videos (Kunal, 16 Dec 2026): the YouTube video of each page of the brand's public website and its channel
 * link. Kept on the panel as the ordinary console page `site-videos` (admin.content, no new panel route); the
 * websites read it from GET /api/v1/content/site-videos. Save writes the draft and publishes it straight away (an
 * ordinary page needs no second admin), audited with the old and new links.
 */
@Controller('panel/site-videos')
@BrandScoped()
export class SiteVideosController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
  ) {}

  private async current(brand: PanelCode, actor: string) {
    const rows = await this.panel.call<PageSummary[]>(brand, actor, 'GET', R.content, {
      key: SITE_VIDEOS_KEY,
      lang: 'en',
    });
    const s = (Array.isArray(rows) ? rows : []).find((p) => p.key === SITE_VIDEOS_KEY && p.lang === 'en');
    if (!s) return { page: null, saved: { links: new Map<string, string>(), channel: '' } };
    const full = await this.panel.call<PageFull>(brand, actor, 'GET', R.contentPage(s.id));
    return { page: full, saved: readSiteVideosBody(full.live?.body) };
  }

  @RequirePermissions('content.manage')
  @Get()
  async get(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal): Promise<SiteVideosView> {
    const { page, saved } = await this.current(b as PanelCode, p.id);
    return {
      ...siteVideoView(b as string, saved),
      page: page
        ? { id: page.id, version: page.version ?? 0, publishedAt: page.live?.publishedAt ?? null }
        : null,
    };
  }

  @RequirePermissions('content.manage')
  @Put()
  async save(
    @Body(new ZodPipe(SiteVideosSave)) body: SiteVideosSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ): Promise<SiteVideosView> {
    const brand = b as PanelCode;
    const { page, saved } = await this.current(brand, p.id);
    const content = siteVideosBody(body);
    let id = page?.id;
    if (id)
      await this.panel.call(brand, p.id, 'PUT', R.contentPage(id), undefined, {
        title: SITE_VIDEOS_TITLE,
        body: content,
      });
    else
      id = (
        await this.panel.call<{ id: string }>(brand, p.id, 'POST', R.content, undefined, {
          key: SITE_VIDEOS_KEY,
          kind: 'page',
          lang: 'en',
          title: SITE_VIDEOS_TITLE,
          body: content,
        })
      ).id;
    const r = await this.panel.call<{ after?: { version?: number } }>(
      brand,
      p.id,
      'POST',
      R.contentAction(id, 'publish'),
    );
    const links = (m: Map<string, string>) =>
      Object.fromEntries([...m].sort(([a], [z]) => a.localeCompare(z)));
    await this.audit.record({
      ...AuditService.fromRequest(req),
      action: 'site_videos.save',
      panel: brand,
      targetType: 'content_page',
      targetId: id,
      before: { links: links(saved.links), channel: saved.channel },
      after: {
        links: links(new Map(body.rows.filter((x) => x.link).map((x) => [x.page, x.link]))),
        channel: body.channel,
      },
      metadata: {
        key: SITE_VIDEOS_KEY,
        version: r.after?.version ?? null,
        ...(body.reason ? { reason: body.reason } : {}),
      },
    });
    return this.get(b, p);
  }
}

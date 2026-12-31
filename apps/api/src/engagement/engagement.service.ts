import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  BASIS_CONSENT,
  BRAND_KITS,
  emptyBrandKit,
  isBuiltInPanel,
  brandKitGaps,
  type BrandKit,
  KIND_BASIS,
  type CampaignCreate,
  type CampaignKind,
  type DataMode,
  type FatiguePolicyUpdate,
  type PanelCode,
  type StudioTemplateSource,
  type SuppressionReason,
  type TemplateCreate,
  type TemplatePlaceholder,
  type TemplateVersionCreate,
  type TimelineQuery,
} from '@madp/contracts';
import { Database } from '../db/database.js';
import {
  automations,
  brandSettings,
  campaignRuns,
  campaigns,
  communicationEvents,
  fatiguePolicies,
  messageTemplates,
  messageTemplateVersions,
} from '../db/schema.js';
import { AuditService } from '../audit/audit.service.js';
import { lintTemplate, render } from './render.js';
import { LEGAL_SLOT } from './win-back-drafts.js';
import { nextSendTime } from './schedule.js';
import { fatigueScore } from './fatigue.js';
import { CONTACT_STATES, audienceFilter, contactColumns, gate } from './gate.js';

interface Actor {
  id: string;
  ip: string | null;
}


const DEFAULT_POLICY = { maxPerWeek: 2, maxPerMonth: 6, quietStartHour: 21, quietEndHour: 8, bands: { high: 60, medium: 30 } };

@Injectable()
export class EngagementService {
  constructor(
    private readonly database: Database,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.database.db;
  }

  // --- templates --------------------------------------------------------------------------------------------

  async createTemplate(body: TemplateCreate, actor: Actor) {
    const [row] = await this.db
      .insert(messageTemplates)
      .values({ ...body, channel: 'email', createdBy: actor.id })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ConflictException(`A ${body.panel.toUpperCase()} template with key ${body.key} exists`);
    await this.log(actor, 'template.created', 'message_template', row.id, { panel: row.panel, kind: row.kind });
    return row;
  }

  async listTemplates(panel?: PanelCode) {
    const templates = await this.db
      .select()
      .from(messageTemplates)
      .where(panel ? eq(messageTemplates.panel, panel) : sql`true`)
      .orderBy(asc(messageTemplates.panel), asc(messageTemplates.key));
    const versions = await this.db
      .select({
        id: messageTemplateVersions.id,
        templateId: messageTemplateVersions.templateId,
        version: messageTemplateVersions.version,
        language: messageTemplateVersions.language,
        subject: messageTemplateVersions.subject,
        status: messageTemplateVersions.status,
        createdBy: messageTemplateVersions.createdBy,
        reviewedBy: messageTemplateVersions.reviewedBy,
        reviewedAt: messageTemplateVersions.reviewedAt,
        reviewNote: messageTemplateVersions.reviewNote,
        createdAt: messageTemplateVersions.createdAt,
      })
      .from(messageTemplateVersions)
      .orderBy(desc(messageTemplateVersions.version));
    return {
      brandKits: await this.brandKits(),
      items: templates.map((t) => ({ ...t, versions: versions.filter((v) => v.templateId === t.id) })),
    };
  }

  /**
   * A studio template made from a mailer pack (see MailersService.toStudio). The first time it creates the template
   * with its source; after that it adds a new draft version to the same template. A studio key already used by a
   * template from somewhere else is refused rather than overwritten.
   */
  async createFromMailer(
    m: { panel: PanelCode; kind: CampaignKind; key: string; name: string; source: StudioTemplateSource; version: TemplateVersionCreate },
    actor: Actor,
  ) {
    let t = await this.db.query.messageTemplates.findFirst({
      where: and(eq(messageTemplates.panel, m.panel), eq(messageTemplates.key, m.key)),
    });
    const same = (x: unknown) => {
      const s = x as StudioTemplateSource | null;
      return !!s && s.pack === m.source.pack && s.template === m.source.template;
    };
    if (t && !same(t.source)) throw new ConflictException(`A ${m.panel.toUpperCase()} template with key ${m.key} exists and was not made from this mailer`);
    const created = !t;
    if (!t) {
      [t] = await this.db
        .insert(messageTemplates)
        .values({ panel: m.panel, key: m.key, name: m.name, kind: m.kind, channel: 'email', source: m.source, createdBy: actor.id })
        .returning();
      await this.log(actor, 'template.created', 'message_template', t!.id, { panel: m.panel, kind: m.kind, fromMailer: `${m.source.pack}/${m.source.template}` });
    } else {
      await this.db.update(messageTemplates).set({ source: m.source }).where(eq(messageTemplates.id, t.id));
    }
    const version = await this.addVersion(t!.id, m.version, actor);
    return { template: { ...t!, source: m.source }, created, version };
  }

  /** New versions start as drafts. Editing an approved version is not possible: add a new version instead. */
  async addVersion(templateId: string, body: TemplateVersionCreate, actor: Actor) {
    const t = await this.db.query.messageTemplates.findFirst({ where: eq(messageTemplates.id, templateId) });
    if (!t) throw new NotFoundException();
    const [{ next } = { next: 1 }] = (
      await this.db.execute<{ next: number }>(
        sql`select coalesce(max(version), 0) + 1 as next from message_template_version where template_id = ${templateId}`,
      )
    ).rows;
    const [row] = await this.db
      .insert(messageTemplateVersions)
      .values({ templateId, version: Number(next), ...body, status: 'draft', createdBy: actor.id })
      .returning();
    await this.log(actor, 'template.version_added', 'message_template_version', row!.id, { version: row!.version });
    return { ...row!, problems: lintTemplate(t.kind as CampaignKind, body) };
  }

  async submitVersion(versionId: string, actor: Actor) {
    const { v, t } = await this.version(versionId);
    if (v.status !== 'draft' && v.status !== 'rejected')
      throw new ConflictException(`Only a draft or rejected version can go to review (this one is ${v.status})`);
    const problems = lintTemplate(t.kind as CampaignKind, v);
    if (problems.length) throw new BadRequestException({ message: 'Fix these before review', problems });
    await this.db.update(messageTemplateVersions).set({ status: 'in_review' }).where(eq(messageTemplateVersions.id, v.id));
    await this.log(actor, 'template.submitted', 'message_template_version', v.id, {});
    return { status: 'in_review' };
  }

  /** Four eyes: the author of a version cannot approve it. Approving retires the template's previous approved one. */
  async reviewVersion(versionId: string, decision: 'approve' | 'reject', note: string | undefined, actor: Actor) {
    const { v, t } = await this.version(versionId);
    if (v.status !== 'in_review') throw new ConflictException(`This version is ${v.status}, not in review`);
    if (v.createdBy === actor.id) throw new ForbiddenException('Someone other than the author must review a version');
    if (decision === 'approve' && lintTemplate(t.kind as CampaignKind, v).length)
      throw new BadRequestException('This version no longer passes the template checks');
    await this.db.transaction(async (tx) => {
      if (decision === 'approve')
        await tx
          .update(messageTemplateVersions)
          .set({ status: 'retired' })
          .where(and(eq(messageTemplateVersions.templateId, t.id), eq(messageTemplateVersions.status, 'approved')));
      await tx
        .update(messageTemplateVersions)
        .set({
          status: decision === 'approve' ? 'approved' : 'rejected',
          reviewedBy: actor.id,
          reviewedAt: new Date(),
          reviewNote: note ?? null,
        })
        .where(eq(messageTemplateVersions.id, v.id));
    });
    await this.log(actor, `template.${decision === 'approve' ? 'approved' : 'rejected'}`, 'message_template_version', v.id, {
      note: note ?? null,
    });
    return { status: decision === 'approve' ? 'approved' : 'rejected' };
  }

  /** Each panel's sender, legal footer, privacy link and logo, from Brands & settings. */
  async brandKits(): Promise<Record<PanelCode, BrandKit>> {
    const rows = await this.db.select().from(brandSettings);
    const out = { ...BRAND_KITS };
    for (const r of rows) {
      const kit: BrandKit = {
        displayName: r.displayName,
        senderName: r.displayName,
        senderAddress: r.supportEmail,
        legalFooter: r.legalName && r.postalAddress ? `${r.legalName}, ${r.postalAddress}` : (r.legalName ?? null),
        privacyUrl: r.privacyUrl,
        // Logos ship with the admin app for the built-in brands only.
        logo: isBuiltInPanel(r.panel) ? `/brands/${r.panel}.png` : null,
        confirmed: false,
      };
      kit.confirmed = brandKitGaps(kit).length === 0;
      out[r.panel as PanelCode] = kit;
    }
    return out;
  }

  /** Renders a version with sample values only; never with a member's data. The brand's logo and legal footer wrap it. */
  async preview(versionId: string) {
    const sample = 'https://example.invalid';
    return this.compose(
      versionId,
      {
        firstName: 'Sample',
        email: 'sample@example.invalid',
        unsubscribeUrl: `${sample}/unsubscribe`,
        preferencesUrl: `${sample}/preferences`,
        profileUrl: `${sample}/profile`,
        accountUrl: `${sample}/account`,
      },
      null,
    );
  }

  /**
   * A version rendered with the given values, wrapped in the brand's logo and legal footer (a mailer pack carries its
   * own). `sendOrigin` null is the console preview: images come from the copies the admin app serves. For a real mail
   * it is MADP's public address, so the logo is an absolute link, and mailer-pack images keep their own host.
   */
  async compose(
    versionId: string,
    values: Partial<Record<TemplatePlaceholder, string>>,
    sendOrigin: string | null,
  ) {
    const c = await this.composer(versionId, sendOrigin);
    return { ...c.meta, ...c.make(values) };
  }

  /** Loads a version and its brand once, for rendering it for many members. */
  async composer(versionId: string, sendOrigin: string | null) {
    const { v, t } = await this.version(versionId);
    const brand = (await this.brandKits())[t.panel] ?? emptyBrandKit(t.panel.toUpperCase());
    const gaps = brandKitGaps(brand);
    const source = t.source as StudioTemplateSource | null;
    const meta = {
      brand,
      panel: t.panel,
      kind: t.kind as CampaignKind,
      versionStatus: v.status,
      from: brand.senderAddress ? `${brand.senderName} <${brand.senderAddress}>` : null,
      brandWarning: gaps.length ? `Still not set in Brands & settings: ${gaps.join(', ')}.` : null,
      problems: lintTemplate(t.kind as CampaignKind, v),
      ...(source ? { source } : {}),
    };
    const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const logo = brand.logo ? (sendOrigin ? `${sendOrigin}${brand.logo}` : brand.logo) : null;
    const header = logo ? `<div style="padding:16px 0"><img src="${esc(logo)}" alt="${esc(brand.displayName)}" height="48"></div>` : '';
    const legal = `${brand.legalFooter ? esc(brand.legalFooter) : '[legal footer not set in Brands &amp; settings]'}${
      brand.privacyUrl ? ` · <a href="${esc(brand.privacyUrl)}">Privacy policy</a>` : ' · [privacy policy link not set]'
    }`;
    const footer = `<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0 12px"><p style="font:12px/1.5 sans-serif;color:#6b7280">${legal}</p>`;
    const make = (values: Partial<Record<TemplatePlaceholder, string>>) => {
      const body = render(v, { panelName: brand.displayName, ...values });
      // A mailer pack carries its own logo, legal footer and privacy link. Its images point at the panels' mail asset
      // host; the preview uses the copies the admin app serves, as the mailer library does.
      if (source)
        return { ...body, html: sendOrigin ? body.html : body.html.split(source.assetHost).join(`/mailers/${source.pack}/`) };
      // A win-back draft has the panel's design and logo in its body; only the legal line is filled in here.
      const framed = v.bodyHtml.includes(LEGAL_SLOT);
      return {
        ...body,
        html: framed
          ? body.html
              .replace(LEGAL_SLOT, () => legal)
              .replaceAll('src="/mailers/', `src="${sendOrigin ?? ''}/mailers/`)
          : `${header}${body.html}${footer}`,
        text: `${body.text}\n\n--\n${brand.legalFooter ?? '[legal footer not set]'}${brand.privacyUrl ? `\nPrivacy policy: ${brand.privacyUrl}` : ''}`,
      };
    };
    return { meta, make };
  }

  private async version(versionId: string) {
    const v = await this.db.query.messageTemplateVersions.findFirst({
      where: eq(messageTemplateVersions.id, versionId),
    });
    if (!v) throw new NotFoundException();
    const t = (await this.db.query.messageTemplates.findFirst({ where: eq(messageTemplates.id, v.templateId) }))!;
    return { v, t };
  }

  // --- policy -------------------------------------------------------------------------------------------------

  async policy(panel: PanelCode) {
    const row = await this.db.query.fatiguePolicies.findFirst({ where: eq(fatiguePolicies.panel, panel) });
    return row
      ? { ...row, bands: row.bands as { high: number; medium: number } }
      : { panel, ...DEFAULT_POLICY, updatedBy: null, updatedAt: null };
  }

  async setPolicy(panel: PanelCode, body: FatiguePolicyUpdate, actor: Actor) {
    const values = { ...body, updatedBy: actor.id, updatedAt: new Date() };
    await this.db
      .insert(fatiguePolicies)
      .values({ panel, ...values })
      .onConflictDoUpdate({ target: fatiguePolicies.panel, set: values });
    await this.log(actor, 'fatigue_policy.updated', 'panel', panel, { ...body });
    return this.policy(panel);
  }

  // --- campaigns ----------------------------------------------------------------------------------------------

  async createCampaign(mode: DataMode, body: CampaignCreate, actor: Actor) {
    const { v, t } = await this.version(body.templateVersionId);
    if (v.status !== 'approved') throw new BadRequestException('A campaign needs an approved template version');
    const [row] = await this.db
      .insert(campaigns)
      .values({
        dataMode: mode,
        panel: t.panel,
        name: body.name,
        kind: t.kind,
        templateVersionId: v.id,
        audience: body.audience,
        status: 'draft',
        createdBy: actor.id,
      })
      .returning();
    await this.log(actor, 'campaign.created', 'campaign', row!.id, { panel: t.panel, kind: t.kind });
    return row!;
  }

  async listCampaigns(mode: DataMode, panel?: PanelCode) {
    const rows = await this.db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.dataMode, mode), panel ? eq(campaigns.panel, panel) : sql`true`))
      .orderBy(desc(campaigns.createdAt));
    const runs = await this.db.select().from(campaignRuns).orderBy(desc(campaignRuns.startedAt));
    return {
      dataMode: mode,
      sendingEnabled: false,
      items: rows.map((c) => ({ ...c, lastRun: runs.find((r) => r.campaignId === c.id) ?? null })),
    };
  }

  async decideCampaign(id: string, decision: 'approve' | 'pause' | 'resume' | 'archive', actor: Actor) {
    const c = await this.db.query.campaigns.findFirst({ where: eq(campaigns.id, id) });
    if (!c) throw new NotFoundException();
    const next: Record<string, { from: string[]; to: string }> = {
      approve: { from: ['draft'], to: 'approved' },
      pause: { from: ['approved'], to: 'paused' },
      resume: { from: ['paused'], to: 'approved' },
      archive: { from: ['draft', 'approved', 'paused'], to: 'archived' },
    };
    const rule = next[decision]!;
    if (!rule.from.includes(c.status)) throw new ConflictException(`Cannot ${decision} a ${c.status} campaign`);
    if (decision === 'approve' && c.createdBy === actor.id)
      throw new ForbiddenException('Someone other than the author must approve a campaign');
    if (decision === 'approve') {
      const { v } = await this.version(c.templateVersionId);
      if (v.status !== 'approved') throw new ConflictException('Its template version is no longer approved');
    }
    await this.db
      .update(campaigns)
      .set({
        status: rule.to,
        updatedAt: new Date(),
        ...(decision === 'approve' ? { approvedBy: actor.id, approvedAt: new Date() } : {}),
      })
      .where(eq(campaigns.id, id));
    await this.log(actor, `campaign.${decision}`, 'campaign', id, {});
    return { status: rule.to };
  }

  /**
   * Works out, for every member of the campaign's panel and audience, whether they would get the message and when,
   * or which rule would stop it. Writes one dry-run timeline line per member. Sending for real is Sending control's
   * "Send now" (MailSender.sendCampaign), behind the Live switches.
   */
  async run(id: string, dryRun: boolean, actor: Actor, now = new Date()) {
    if (!dryRun)
      throw new ForbiddenException(
        'This is the dry run. To send for real, use "Send now" on the campaign; it needs the Live switches on in Sending control.',
      );
    const c = await this.db.query.campaigns.findFirst({ where: eq(campaigns.id, id) });
    if (!c) throw new NotFoundException();
    if (c.status !== 'approved') throw new ConflictException(`Only an approved campaign can run (this one is ${c.status})`);
    const policy = await this.policy(c.panel);
    const basis = KIND_BASIS[c.kind as CampaignKind];
    const consent = BASIS_CONSENT[basis];
    const rows = await this.campaignAudience(c, consent, now);
    const [run] = await this.db
      .insert(campaignRuns)
      .values({ campaignId: c.id, dryRun: true, requestedBy: actor.id })
      .returning({ id: campaignRuns.id });
    const reasons: Partial<Record<SuppressionReason, number>> = {};
    const events: (typeof communicationEvents.$inferInsert)[] = [];
    let planned = 0;
    let delayedByQuietHours = 0;
    for (const r of rows.rows) {
      const reason = gate(r, basis, consent, policy, r.already);
      const plannedFor = reason ? null : nextSendTime(now, r.timezone, policy.quietStartHour, policy.quietEndHour);
      if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1;
      else {
        planned++;
        if (plannedFor!.getTime() !== now.getTime()) delayedByQuietHours++;
      }
      events.push({
        dataMode: c.dataMode,
        masterPersonId: r.person,
        panel: c.panel,
        campaignId: c.id,
        runId: run!.id,
        channel: 'email',
        state: reason ? 'suppressed' : 'planned',
        reason,
        dryRun: true,
        plannedFor,
        occurredAt: now,
      });
    }
    for (let i = 0; i < events.length; i += 1000) await this.db.insert(communicationEvents).values(events.slice(i, i + 1000));
    const counts = {
      audience: rows.rows.length,
      planned,
      suppressed: rows.rows.length - planned,
      delayedByQuietHours,
      reasons,
      consentRequired: consent,
      basis,
    };
    await this.db.update(campaignRuns).set({ counts, finishedAt: new Date() }).where(eq(campaignRuns.id, run!.id));
    await this.log(actor, 'campaign.dry_run', 'campaign', c.id, { runId: run!.id, ...counts });
    return { runId: run!.id, dryRun: true, ...counts };
  }

  /** Every member of a campaign's panel and audience, with what the contact gate needs and their contact details. */
  async campaignAudience(c: typeof campaigns.$inferSelect, consent: string | null, now: Date) {
    const audience = c.audience as { categories?: string[]; countries?: string[] };
    return this.db.execute<{
      person: string;
      membership: string;
      email_enc: string | null;
      first_name_enc: string | null;
      status: string;
      has_email: boolean;
      email_rejected: boolean;
      timezone: string | null;
      minor: boolean;
      consent: string | null;
      week: string;
      month: string;
      opted_out: boolean;
      bounced: boolean;
      already: boolean;
    }>(sql`
      select pm.master_person_id as person, pm.id as membership, si.email_enc, si.first_name_enc, si.timezone,
        ${contactColumns(consent, now)},
        exists (select 1 from communication_event e where e.master_person_id = pm.master_person_id and e.campaign_id = ${c.id}
          and not e.dry_run and e.state = any(${`{${CONTACT_STATES.join(',')}}`}::text[])) as already
      from panel_membership pm
      join source_identity si on si.id = pm.source_identity_id
      join master_person mp on mp.id = pm.master_person_id
      where ${audienceFilter(c.dataMode, c.panel, audience)}`);
  }

  // --- timeline -----------------------------------------------------------------------------------------------

  async timeline(personId: string, q: TimelineQuery) {
    const rows = await this.db
      .select({
        id: communicationEvents.id,
        panel: communicationEvents.panel,
        channel: communicationEvents.channel,
        state: communicationEvents.state,
        reason: communicationEvents.reason,
        dryRun: communicationEvents.dryRun,
        plannedFor: communicationEvents.plannedFor,
        occurredAt: communicationEvents.occurredAt,
        campaignId: communicationEvents.campaignId,
        campaign: campaigns.name,
        kind: campaigns.kind,
        automationId: communicationEvents.automationId,
        automation: automations.name,
        trigger: automations.trigger,
        step: communicationEvents.step,
      })
      .from(communicationEvents)
      .leftJoin(campaigns, eq(campaigns.id, communicationEvents.campaignId))
      .leftJoin(automations, eq(automations.id, communicationEvents.automationId))
      .where(
        and(
          eq(communicationEvents.masterPersonId, personId),
          q.panel ? eq(communicationEvents.panel, q.panel) : sql`true`,
          q.includeDryRuns === 'true' ? sql`true` : eq(communicationEvents.dryRun, false),
        ),
      )
      .orderBy(desc(communicationEvents.occurredAt))
      .limit(q.limit);
    // Fatigue per panel, from real contacts only.
    const panels = [...new Set(rows.map((r) => r.panel))];
    const fatigue = [];
    for (const panel of panels) {
      const [f] = (
        await this.db.execute<{ m: string; u: string; c: string; o: boolean }>(sql`
          select
            count(*) filter (where state = any(${`{${CONTACT_STATES.join(',')}}`}::text[]) and occurred_at > now() - interval '30 days') as m,
            count(*) filter (where state in ('sent', 'delivered') and occurred_at > now() - interval '30 days') as u,
            count(*) filter (where state = 'complained') as c,
            bool_or(state = 'opted_out') as o
          from communication_event where master_person_id = ${personId} and panel = ${panel} and not dry_run`)
      ).rows;
      const policy = await this.policy(panel);
      fatigue.push({
        panel,
        ...fatigueScore(
          { messages30d: Number(f?.m ?? 0), unanswered30d: Number(f?.u ?? 0), complaints: Number(f?.c ?? 0), optedOut: Boolean(f?.o) },
          policy.bands,
        ),
      });
    }
    return { items: rows, fatigue };
  }

  private async log(actor: Actor, action: string, targetType: string, targetId: string, metadata: Record<string, unknown>) {
    await this.audit.record({ actorId: actor.id, actorType: 'admin', action, targetType, targetId, metadata, ip: actor.ip });
  }
}

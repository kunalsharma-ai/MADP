import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MailerParams, MailerQuery, MailerToStudio, type BrandSelection } from '@madp/contracts';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MailersService } from './mailers.service.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { SupportMailer } from '../support/support-mailer.js';
import { renderSupportMail, type SupportMailKind } from '../support/support-mail-template.js';
import { ACCOUNT_MAIL_KINDS, renderAccountMail } from '../panel-admin/account-mail.js';

/** Sample words for the Support previews: no member, no ticket, nothing personal. */
const SUPPORT_SAMPLES: Record<SupportMailKind, string> = {
  resolved:
    'We checked your account and the missing points are now added. They show on your dashboard within a few minutes.',
  reply:
    'Thank you for writing to us. We checked your account and the points for your last survey are now added. They show on your dashboard within a few minutes.',
};

/** The panels' mailer packs, read-only, for the selected brand. Previews use the designers' sample data only. */
@Controller('communications/mailers')
export class MailersController {
  constructor(
    private readonly panelDirectory: PanelDirectory,
    private readonly mailers: MailersService,
    private readonly engagement: EngagementService,
    private readonly supportMailer: SupportMailer,
  ) {}

  /**
   * The support mails MADP itself sends (ticket reply and "solved"), for each panel in the brand, rendered with
   * sample words and the brand's own settings (logo, signature, support address, legal footer, privacy link).
   * Read-only: nothing is sent from here.
   */
  @RequirePermissions('communications.read')
  @BrandScoped({ allowAll: true })
  @Get('support')
  async support(@Query(new ZodPipe(MailerQuery)) q: MailerQuery, @CurrentBrand() brand: BrandSelection) {
    const out = [];
    for (const panel of this.panelDirectory.forBrand(brand, q.panel)) {
      const b = await this.supportMailer.brand(panel);
      for (const kind of ['resolved', 'reply'] as const) {
        const m = renderSupportMail(b, {
          kind,
          ticketNo: 'SAMPLE-10088',
          firstName: 'Asha',
          message: SUPPORT_SAMPLES[kind],
        });
        out.push({
          panel,
          kind,
          subject: m.subject,
          html: m.html,
          text: m.text,
          replyTo: b.supportEmail ?? null,
        });
      }
    }
    return { mails: out };
  }

  /**
   * The account mails MADP sends when Data requests puts a member's account on hold, deactivates or deletes it, deletes
   * it for good or makes it active again (14 Dec 2026), for each panel in the brand, with sample dates and the brand's
   * own settings. Read-only: nothing is sent from here.
   */
  @RequirePermissions('communications.read')
  @BrandScoped({ allowAll: true })
  @Get('account')
  async account(@Query(new ZodPipe(MailerQuery)) q: MailerQuery, @CurrentBrand() brand: BrandSelection) {
    const at = new Date(Date.UTC(2026, 11, 14));
    const day = 86_400_000;
    const out = [];
    for (const panel of this.panelDirectory.forBrand(brand, q.panel)) {
      const b = await this.supportMailer.brand(panel);
      for (const kind of ACCOUNT_MAIL_KINDS) {
        const days = kind === 'deactivate' ? 60 : kind === 'delete' ? 30 : null;
        const m = renderAccountMail(b, {
          kind,
          firstName: 'Asha',
          at,
          days,
          until: days ? new Date(at.getTime() + days * day) : null,
          restoreUntil: kind === 'delete' ? new Date(at.getTime() + 30 * day) : null,
          note:
            kind === 'hold' ? 'We are checking some recent survey answers and will be in touch soon.' : null,
        });
        out.push({
          panel,
          kind,
          subject: m.subject,
          html: m.html,
          text: m.text,
          replyTo: b.supportEmail ?? null,
        });
      }
    }
    return { mails: out };
  }

  @RequirePermissions('communications.read')
  @BrandScoped({ allowAll: true })
  @Get()
  list(@Query(new ZodPipe(MailerQuery)) q: MailerQuery, @CurrentBrand() brand: BrandSelection) {
    return this.mailers.list(this.panelDirectory.forBrand(brand, q.panel), q.pack);
  }

  @RequirePermissions('communications.read')
  @BrandScoped({ allowAll: true })
  @Get(':pack/:id')
  detail(@Param(new ZodPipe(MailerParams)) p: MailerParams, @CurrentBrand() brand: BrandSelection) {
    return this.mailers.detail(this.panelDirectory.forBrand(brand), p.pack, p.id);
  }

  @RequirePermissions('communications.read')
  @BrandScoped({ allowAll: true })
  @Get(':pack/:id/preview')
  preview(@Param(new ZodPipe(MailerParams)) p: MailerParams, @CurrentBrand() brand: BrandSelection) {
    return this.mailers.preview(this.panelDirectory.forBrand(brand), p.pack, p.id);
  }

  /**
   * Makes a studio template (a new draft version) from a campaign mailer, for the brand's own panel. It goes through
   * the studio's review like any other version, and nothing is sent.
   */
  @RequirePermissions('communications.manage')
  @BrandScoped()
  @Post(':pack/:id/studio')
  async toStudio(
    @Param(new ZodPipe(MailerParams)) p: MailerParams,
    @Body(new ZodPipe(MailerToStudio)) b: MailerToStudio,
    @CurrentBrand() brand: BrandSelection,
    @CurrentPrincipal() principal: Principal,
    @Req() req: Request,
  ) {
    const m = this.mailers.toStudio(this.panelDirectory.forBrand(brand), p.pack, p.id, b.subject);
    const r = await this.engagement.createFromMailer(
      { ...m, key: b.key ?? m.key },
      { id: principal.id, ip: req.ip ?? null },
    );
    return { ...r, added: m.added };
  }
}

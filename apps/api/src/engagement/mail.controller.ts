import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import {
  AutomationSendNow,
  AutomationSendingUpdate,
  CampaignSend,
  MailCancel,
  MailLiveUpdate,
  MailPanelUpdate,
  MailQueueQuery,
  MailStopAll,
  MailTestAddresses,
  MailTestSend,
  ManualMemberSend,
  PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { CurrentPrincipal, Public, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AudienceService } from '../audience/audience.service.js';
import { AutomationService } from './automation.service.js';
import { MailSender } from './mail-sender.js';
import { escapeHtml } from './render.js';

const actor = (p: Principal, req: Request) => ({ id: p.id, ip: req.ip ?? null });

/**
 * Sending control: the master Live switch, each brand's switch and daily limit, the test list, Stop all, the queue,
 * test mails, one-off mails by hand, sending a campaign and an automation's own switch. Switches are Super Admin's
 * (switches.flip); sending and stopping need communications.approve.
 */
@Controller('communications/sending')
export class MailController {
  constructor(
    private readonly mail: MailSender,
    private readonly automations: AutomationService,
    private readonly audience: AudienceService,
  ) {}

  @RequirePermissions('communications.read')
  @Get()
  view(@CurrentPrincipal() p: Principal) {
    return this.mail.view(this.audience.defaultMode(), {
      flip: hasOn(p, 'all', ['switches.flip']),
      send: hasOn(p, 'all', ['communications.approve']),
    });
  }

  @RequirePermissions('switches.flip')
  @Put('live')
  live(@Body(new ZodPipe(MailLiveUpdate)) b: MailLiveUpdate, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.setLive(b.live, b.reason, actor(p, req));
  }

  @RequirePermissions('switches.flip')
  @Put('supply360')
  supply360(@Body(new ZodPipe(MailLiveUpdate)) b: MailLiveUpdate, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.setSupply360(b.live, b.reason, actor(p, req));
  }

  @RequirePermissions('switches.flip')
  @Put('panels/:panel')
  panel(
    @Param('panel', new ZodPipe(PanelCode)) panel: PanelCode,
    @Body(new ZodPipe(MailPanelUpdate)) b: MailPanelUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.mail.setPanel(panel, b, b.reason, actor(p, req));
  }

  @RequirePermissions('switches.flip')
  @Put('test-addresses')
  testAddresses(@Body(new ZodPipe(MailTestAddresses)) b: MailTestAddresses, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.setTestAddresses(b.addresses, b.reason, actor(p, req));
  }

  @RequirePermissions('communications.approve')
  @Post('stop-all')
  @HttpCode(200)
  stopAll(@Body(new ZodPipe(MailStopAll)) b: MailStopAll, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.stopAll(b.reason, actor(p, req));
  }

  @RequirePermissions('communications.read')
  @Get('queue')
  queue(@Query(new ZodPipe(MailQueueQuery)) q: MailQueueQuery) {
    return this.mail.queue(q);
  }

  @RequirePermissions('communications.approve')
  @Post('queue/:id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(MailCancel)) b: MailCancel,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.mail.cancel(id, b.reason, actor(p, req));
  }

  @RequirePermissions('communications.manage')
  @Post('test')
  @HttpCode(200)
  test(@Body(new ZodPipe(MailTestSend)) b: MailTestSend, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.testSend(b.templateVersionId, b.to, actor(p, req));
  }

  @RequirePermissions('communications.approve', 'panellists.read')
  @Post('manual')
  @HttpCode(200)
  manual(@Body(new ZodPipe(ManualMemberSend)) b: ManualMemberSend, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.mail.manualMember(this.audience.defaultMode(), b, actor(p, req));
  }

  @RequirePermissions('communications.approve')
  @Post('campaigns/:id/send')
  @HttpCode(200)
  sendCampaign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(CampaignSend)) b: CampaignSend,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.mail.sendCampaign(id, b.reason, actor(p, req));
  }

  @RequirePermissions('switches.flip')
  @Put('automations/:id')
  automation(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(AutomationSendingUpdate)) b: AutomationSendingUpdate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.automations.setSending(id, b, b.reason, actor(p, req));
  }

  @RequirePermissions('communications.approve')
  @Post('automations/:id/send-now')
  @HttpCode(200)
  sendNow(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(AutomationSendNow)) b: AutomationSendNow,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.automations.run(id, false, new Date(), actor(p, req), b.reason);
  }
}

/** A small page of its own: the API's usual policy forbids styles and forms. */
const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

function page(res: Response, status: number, title: string, body: string) {
  res
    .status(status)
    .setHeader('content-security-policy', PAGE_CSP)
    .setHeader('content-type', 'text/html; charset=utf-8')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>` +
        `<body style="font:16px/1.5 system-ui,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:48px 16px"><main style="max-width:480px;margin:auto;background:#fff;border-radius:16px;padding:32px;box-shadow:0 1px 3px rgba(0,0,0,.08)">${body}</main></body></html>`,
    );
}

/**
 * The unsubscribe link in every member mail (and its one-click form, RFC 8058). Opening the link only asks; the
 * button (or a one-click POST from the mail app) records the opt-out, so a mail scanner that follows links changes
 * nothing.
 */
@Controller('mail/unsubscribe')
export class UnsubscribeController {
  constructor(private readonly mail: MailSender) {}

  @Public()
  @Get()
  async ask(@Query('t') t: string | undefined, @Res() res: Response) {
    const target = t ? await this.mail.unsubscribeTarget(String(t)) : null;
    if (!target) return page(res, 404, 'Link not valid', '<h1 style="font-size:22px">This link is not valid</h1><p>Please use the link in your latest e-mail.</p>');
    const name = escapeHtml(target.panelName);
    return page(
      res,
      200,
      `Unsubscribe from ${target.panelName}`,
      `<h1 style="font-size:22px">Stop e-mails from ${name}?</h1><p>You will no longer get reminders and news by e-mail from ${name}. Your account stays as it is.</p>` +
        `<form method="post" action="?t=${encodeURIComponent(String(t))}"><button type="submit" style="font:inherit;background:#4f46e5;color:#fff;border:0;border-radius:10px;padding:12px 20px;cursor:pointer">Unsubscribe</button></form>`,
    );
  }

  @Public()
  @Post()
  async confirm(@Query('t') t: string | undefined, @Req() req: Request, @Res() res: Response) {
    const done = t ? await this.mail.unsubscribe(String(t), req.ip ?? null) : null;
    if (!done) return page(res, 404, 'Link not valid', '<h1 style="font-size:22px">This link is not valid</h1>');
    const name = escapeHtml(done.panelName);
    return page(res, 200, 'Unsubscribed', `<h1 style="font-size:22px">You are unsubscribed</h1><p>${name} will not e-mail you reminders or news any more.</p>`);
  }
}

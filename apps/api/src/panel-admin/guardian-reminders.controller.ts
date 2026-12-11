import { Body, Controller, Get, Post, Put, Query, Req, Res } from '@nestjs/common';
import {
  GuardianReminderLive,
  GuardianReminderPreviewQuery,
  GuardianReminderReview,
  GuardianReminderSave,
  GuardianReminderSendNow,
  type BrandSelection,
  type PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import {
  BrandScoped,
  CurrentBrand,
  CurrentPrincipal,
  Public,
  RequirePermissions,
} from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { escapeHtml } from '../engagement/render.js';
import { GuardianReminders } from './guardian-reminders.js';

const actor = (p: Principal, req: Request) => ({ id: p.id, ip: req.ip ?? null });

/**
 * Guardian reminders on the Teen registrations screen (11 Dec 2026): the rules, four-eyes approval, the Live switch,
 * a dry run, "Remind guardian now" for ticked registrations and a preview of the two mails.
 */
@Controller('panel/guardian-reminders')
@BrandScoped()
export class GuardianRemindersController {
  constructor(private readonly reminders: GuardianReminders) {}

  @RequirePermissions('teen.read')
  @Get()
  view(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    return this.reminders.view(brand, p.id, {
      edit: hasOn(p, brand, ['teen.review']),
      approve: hasOn(p, brand, ['communications.approve']),
      flip: hasOn(p, brand, ['switches.flip']),
      send: hasOn(p, brand, ['teen.review']),
    });
  }

  @RequirePermissions('teen.review')
  @Put()
  save(
    @Body(new ZodPipe(GuardianReminderSave)) body: GuardianReminderSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.reminders.save(b as PanelCode, body.rules, body.reason, actor(p, req));
  }

  @RequirePermissions('communications.approve')
  @Post('review')
  review(
    @Body(new ZodPipe(GuardianReminderReview)) body: GuardianReminderReview,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.reminders.review(b as PanelCode, body.decision, body.note, actor(p, req));
  }

  @RequirePermissions('switches.flip')
  @Post('live')
  live(
    @Body(new ZodPipe(GuardianReminderLive)) body: GuardianReminderLive,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.reminders.setLive(b as PanelCode, body.live, body.reason, actor(p, req));
  }

  /** What the hourly run would do right now. Sends nothing. */
  @RequirePermissions('teen.read')
  @Post('dry-run')
  dryRun(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.reminders.run(b as PanelCode, { dryRun: true }, actor(p, req));
  }

  /** "Remind guardian now" for ticked registrations: dry run unless `dryRun: false` with a reason. */
  @RequirePermissions('teen.review')
  @Post('send-now')
  sendNow(
    @Body(new ZodPipe(GuardianReminderSendNow)) body: GuardianReminderSendNow,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.reminders.run(
      b as PanelCode,
      { dryRun: body.dryRun, ids: body.ids, ...(body.reason ? { reason: body.reason } : {}) },
      actor(p, req),
    );
  }

  @RequirePermissions('teen.read')
  @Get('preview')
  async preview(
    @Query(new ZodPipe(GuardianReminderPreviewQuery)) q: { step: number },
    @CurrentBrand() b: BrandSelection,
  ) {
    return this.reminders.preview(b as PanelCode, q.step === 2 ? 2 : 1);
  }
}

function page(res: Response, status: number, title: string, body: string) {
  res
    .status(status)
    .type('html')
    .set('cache-control', 'no-store')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>` +
        `<body style="font-family:system-ui,sans-serif;max-width:520px;margin:12vh auto;padding:0 20px;color:#1f2937;line-height:1.6">${body}</body></html>`,
    );
}

/**
 * The guardian's "Stop these reminders" link (also the mail's List-Unsubscribe, RFC 8058). Opening it only asks; the
 * button or a one-click POST records the stop, so a mail scanner that follows links changes nothing.
 */
@Controller('mail/guardian-stop')
export class GuardianStopController {
  constructor(private readonly reminders: GuardianReminders) {}

  @Public()
  @Get()
  async ask(@Query('t') t: string | undefined, @Res() res: Response) {
    const target = t ? this.reminders.readStopToken(String(t)) : null;
    if (!target)
      return page(
        res,
        404,
        'Link not valid',
        '<h1 style="font-size:22px">This link is not valid</h1><p>Please use the link in the latest e-mail.</p>',
      );
    const name = escapeHtml(await this.reminders.panelName(target.panel));
    return page(
      res,
      200,
      `Stop reminders from ${name}`,
      `<h1 style="font-size:22px">Stop the Teen Panel reminders?</h1><p>${name} will not send you any more reminders about a Teen Panel request. Nothing else changes, and the request does not go ahead without you.</p>` +
        `<form method="post" action="?t=${encodeURIComponent(String(t))}"><button type="submit" style="font:inherit;background:#4f46e5;color:#fff;border:0;border-radius:10px;padding:12px 20px;cursor:pointer">Stop the reminders</button></form>`,
    );
  }

  @Public()
  @Post()
  async confirm(@Query('t') t: string | undefined, @Req() req: Request, @Res() res: Response) {
    const done = t ? await this.reminders.stop(String(t), req.ip ?? null) : null;
    if (!done)
      return page(res, 404, 'Link not valid', '<h1 style="font-size:22px">This link is not valid</h1>');
    return page(
      res,
      200,
      'Reminders stopped',
      `<h1 style="font-size:22px">Done: no more reminders</h1><p>${escapeHtml(done.panelName)} will not remind you about this Teen Panel request again.</p>`,
    );
  }
}

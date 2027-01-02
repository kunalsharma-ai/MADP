import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ParentAsk,
  ParentStop,
  TeenSurveyDecision,
  type BrandSelection,
  type PanelCode,
} from '@madp/contracts';
import type { Request, Response } from 'express';
import { hasOn } from '../auth/access.js';
import type { Principal } from '../auth/auth.types.js';
import {
  BrandScoped,
  CurrentBrand,
  CurrentPrincipal,
  Public,
  RequirePermissions,
} from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { escapeHtml } from '../engagement/render.js';
import { PanelDirectory } from '../panels/panel-directory.js';
import { FamilyService } from './family.service.js';

const actor = (p: Principal, req: Request) => ({ id: p.id, ip: req.ip ?? null });

/** Parents and teens with their survey counts, the question to parents, and the surveys to approve for teens. */
@Controller('family')
@BrandScoped({ allowAll: true })
export class FamilyController {
  constructor(
    private readonly family: FamilyService,
    private readonly directory: PanelDirectory,
  ) {}

  private panels(b: BrandSelection): PanelCode[] {
    return b === 'all' ? this.directory.all().map((p) => p.code) : [b];
  }

  @RequirePermissions('teen.read')
  @Get('parents')
  parents(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.family.parents(this.panels(b), {
      ...actor(p, req),
      pii: hasOn(p, b, ['panellists.pii.read']),
    });
  }

  /** Numbers only: no names, so it is not audited as a read of personal data. */
  @RequirePermissions('teen.read')
  @Get('summary')
  summary(@CurrentBrand() b: BrandSelection) {
    return this.family.summary(this.panels(b));
  }

  @RequirePermissions('teen.read')
  @Get('teens')
  teens(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.family.teens(this.panels(b), { ...actor(p, req), pii: hasOn(p, b, ['panellists.pii.read']) });
  }

  /** Reads the parents lists from the panels now, instead of at the next sync. */
  @RequirePermissions('teen.read')
  @Post('refresh')
  @HttpCode(200)
  async refresh(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return { panels: await this.family.refresh(this.panels(b), actor(p, req)) };
  }

  @RequirePermissions('communications.approve')
  @Post('parents/ask')
  @HttpCode(200)
  ask(
    @Body(new ZodPipe(ParentAsk)) body: ParentAsk,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.family.ask(this.panels(b), body, actor(p, req));
  }

  @RequirePermissions('teen.read')
  @Get('parents/mail-preview')
  preview(@CurrentBrand() b: BrandSelection) {
    const [first] = this.panels(b);
    if (!first) throw new ServiceUnavailableException('No panel is set up');
    return this.family.preview(first);
  }

  @RequirePermissions('teen.review')
  @Post('parents/:id/stop')
  @HttpCode(200)
  stop(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(ParentStop)) body: ParentStop,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.family.stop(id, this.panels(b), body.reason, actor(p, req));
  }

  @RequirePermissions('teen.read')
  @Get('teen-surveys')
  surveys(@CurrentBrand() b: BrandSelection) {
    return this.family.surveys(this.panels(b));
  }

  @RequirePermissions('teen.review')
  @Post('teen-surveys/:id/decision')
  @HttpCode(200)
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(TeenSurveyDecision)) body: TeenSurveyDecision,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.family.decide(id, this.panels(b), body, actor(p, req));
  }
}

/** A small page of its own: the API's usual policy forbids styles and forms. */
const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const H1 = 'margin:0 0 12px;font-size:24px;line-height:1.3';
const button = (value: string, label: string, main: boolean) =>
  `<button type="submit" name="a" value="${value}" style="font:inherit;font-weight:600;cursor:pointer;border-radius:12px;padding:13px 22px;margin:0 10px 10px 0;${
    main
      ? 'background:#4f46e5;color:#fff;border:1px solid #4f46e5'
      : 'background:#fff;color:#0f172a;border:1px solid #cbd5e1'
  }">${label}</button>`;

function page(res: Response, status: number, title: string, body: string) {
  res
    .status(status)
    .setHeader('content-security-policy', PAGE_CSP)
    .setHeader('content-type', 'text/html; charset=utf-8')
    .setHeader('cache-control', 'no-store')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>` +
        `<body style="font:16px/1.6 system-ui,sans-serif;background:#f5f7ff;color:#0f172a;margin:0;padding:48px 16px"><main style="max-width:520px;margin:auto;background:#fff;border-radius:20px;padding:32px;box-shadow:0 8px 30px rgba(15,23,42,.08)">${body}</main></body></html>`,
    );
}

const INVALID = `<h1 style="${H1}">This link is not valid any more</h1><p>Please use the link in your latest e-mail. If your teen is no longer on the panel, there is nothing left to do.</p>`;

/**
 * The link in the mails to parents (also their List-Unsubscribe, RFC 8058): their own yes or no to surveys, or
 * stopping the surveys for a teen. Opening it only asks; a button records the answer. A one-click POST from a mail app
 * carries no choice and always means no.
 */
@Controller('mail/parent-surveys')
export class ParentSurveysController {
  constructor(private readonly family: FamilyService) {}

  @Public()
  @Get()
  async ask(@Query('t') t: string | undefined, @Res() res: Response) {
    const x = t ? await this.family.target(String(t)) : null;
    if (!x) return page(res, 404, 'Link not valid', INVALID);
    const name = escapeHtml(x.panelName);
    const teen = escapeHtml(x.teen ?? 'your teen');
    const form = (buttons: string) =>
      `<form method="post" action="?t=${encodeURIComponent(String(t))}" style="margin-top:20px">${buttons}</form>`;
    if (x.kind === 'parent')
      return page(
        res,
        200,
        `${x.panelName} surveys for parents`,
        `<h1 style="${H1}">Would you like surveys too?</h1><p>${name} sometimes has surveys for parents and guardians. Say yes and we e-mail you when there is one for you. You can change your mind at any time with the same link.</p>` +
          `<p>Nothing changes for your teen, whatever you choose.</p>${now(x.status, 'You said yes.', 'You said no.')}` +
          form(button('yes', 'Yes, send me surveys', true) + button('no', 'No, thank you', false)),
      );
    const off = x.status === 'denied' || x.status === 'withdrawn';
    return page(
      res,
      200,
      `${x.panelName} surveys for your teen`,
      off
        ? `<h1 style="${H1}">Surveys for ${teen} are stopped</h1><p>${name} sends no new surveys for ${teen}. You can start them again here.</p>${form(button('yes', 'Start them again', true))}`
        : `<h1 style="${H1}">Stop surveys for ${teen}?</h1><p>${name} will send no new surveys for ${teen} and no e-mails about them. The account stays as it is.</p>${form(button('no', 'Stop these surveys', true))}`,
    );
  }

  @Public()
  @Post()
  async answer(
    @Query('t') t: string | undefined,
    @Body() body: { a?: unknown } | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const yes = body?.a === 'yes';
    const x = t ? await this.family.answerLink(String(t), yes, req.ip ?? null) : null;
    if (!x) return page(res, 404, 'Link not valid', INVALID);
    const name = escapeHtml(x.panelName);
    const teen = escapeHtml(x.teen ?? 'your teen');
    const done =
      x.kind === 'parent'
        ? yes
          ? [
              'Thank you, you are in',
              `${name} will e-mail you when there is a survey for parents. Every mail has a link to stop.`,
            ]
          : [
              'Done: no surveys for you',
              `${name} will not send you surveys of your own. Nothing changes for your teen.`,
            ]
        : yes
          ? ['Done: surveys are on again', `${name} will tell you when there is a new survey for ${teen}.`]
          : [
              'Done: surveys are stopped',
              `${name} will send no new surveys for ${teen}. The account stays as it is.`,
            ];
    return page(res, 200, done[0]!, `<h1 style="${H1}">${done[0]}</h1><p>${done[1]}</p>`);
  }
}

const now = (status: string | null, yes: string, no: string) =>
  status === 'granted'
    ? `<p><strong>${yes}</strong></p>`
    : status === 'denied' || status === 'withdrawn'
      ? `<p><strong>${no}</strong></p>`
      : '';

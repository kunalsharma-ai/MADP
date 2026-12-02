import { SkipThrottle } from '@nestjs/throttler';
import { Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { IntakeClarify, IntakeFeedback, IntakeMessage, IntakeTicketCreate } from '@madp/contracts';
import { Public } from '../auth/decorators.js';
import { IntakeAuth, parseIntake } from './intake-auth.js';
import { IntakeError, SupportTickets } from './support-tickets.js';

const TicketNo = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]{1,15}-\d{4}-\d{5,}$/, 'a ticket number like T2O-2612-00451');
const MemberId = z.string().trim().min(1).max(80);
const Lang = z.enum(['en', 'hi']).catch('en');
const Uuid = z.string().uuid();
const IdemKey = z.string().regex(/^[A-Za-z0-9._:-]{8,120}$/);

/**
 * The Ticket API a panel's backend calls (spec 16.1). Each call is signed with the panel's intake key (IntakeAuth),
 * the member is the panel's own member id, and every ticket call checks that the member owns the ticket. A member's
 * browser never calls MADP: the panel's Help / Raise Ticket / My Tickets pages call their own backend, which calls
 * this. Errors are `{ error, message, fields? }`.
 */
@Controller('support/intake')
@Public()
// Every member's call comes from the panel's one backend address; the per-member limits and the signature brake apply.
@SkipThrottle()
export class SupportIntakeController {
  constructor(
    private readonly auth: IntakeAuth,
    private readonly tickets: SupportTickets,
  ) {}

  private no(v: string) {
    const r = TicketNo.safeParse(v);
    if (!r.success) throw new IntakeError(404, 'NOT_FOUND', 'No such ticket');
    return r.data;
  }

  @Post('tickets')
  @HttpCode(201)
  async create(@Req() req: RawBodyRequest<Request>) {
    const panel = await this.auth.verify(req);
    const key = req.header('idempotency-key');
    if (key !== undefined && !IdemKey.safeParse(key).success)
      throw new IntakeError(422, 'VALIDATION', 'Idempotency-Key must be 8 to 120 letters, digits or ._:-', [
        'Idempotency-Key',
      ]);
    return this.tickets.create(panel, parseIntake(IntakeTicketCreate, req.body), key);
  }

  @Get('members/:member/tickets')
  async list(@Req() req: RawBodyRequest<Request>, @Param('member') member: string) {
    const panel = await this.auth.verify(req);
    return { tickets: await this.tickets.memberTickets(panel, parseIntake(MemberId, member)) };
  }

  /** The badge count on the panel's "My tickets" link. */
  @Get('members/:member/unread')
  async unread(@Req() req: RawBodyRequest<Request>, @Param('member') member: string) {
    const panel = await this.auth.verify(req);
    return this.tickets.unread(panel, parseIntake(MemberId, member));
  }

  @Get('tickets/:no')
  async thread(
    @Req() req: RawBodyRequest<Request>,
    @Param('no') no: string,
    @Query('member_id') member: string,
  ) {
    const panel = await this.auth.verify(req);
    return this.tickets.thread(panel, this.no(no), parseIntake(MemberId, member));
  }

  /** A member's reply. On a solved ticket within the reopen window it reopens the ticket; later it answers 409 CLOSED. */
  @Post('tickets/:no/messages')
  @HttpCode(201)
  async message(@Req() req: RawBodyRequest<Request>, @Param('no') no: string) {
    const panel = await this.auth.verify(req);
    const b = parseIntake(IntakeMessage, req.body);
    return this.tickets.memberMessage(panel, this.no(no), b.member_id, b.message, b.attachment ?? null);
  }

  /** "Did this solve your problem?" Yes / No. */
  @Post('tickets/:no/feedback')
  @HttpCode(200)
  async feedback(@Req() req: RawBodyRequest<Request>, @Param('no') no: string) {
    const panel = await this.auth.verify(req);
    const b = parseIntake(IntakeFeedback, req.body);
    return this.tickets.feedback(panel, this.no(no), b.member_id, b.solved);
  }

  /** The member's pick from the clarification menu (or "Something else" and its two questions). */
  @Post('tickets/:no/clarify')
  @HttpCode(200)
  async clarify(@Req() req: RawBodyRequest<Request>, @Param('no') no: string) {
    const panel = await this.auth.verify(req);
    const b = parseIntake(IntakeClarify, req.body);
    return this.tickets.clarify(panel, this.no(no), b.member_id, b.intent_code, b.about, b.recent);
  }

  /** A screenshot on the ticket, for the member who owns it. */
  @Get('tickets/:no/attachments/:id')
  async attachment(
    @Req() req: RawBodyRequest<Request>,
    @Res() res: Response,
    @Param('no') no: string,
    @Param('id') id: string,
    @Query('member_id') member: string,
  ) {
    const panel = await this.auth.verify(req);
    const t = await this.tickets.owned(panel, this.no(no), parseIntake(MemberId, member));
    const a = await this.tickets.attachment(t.id, parseIntake(Uuid, id));
    res.setHeader('content-type', a.mime);
    res.setHeader('content-disposition', `inline; filename="${a.name.replace(/"/g, '')}"`);
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(Buffer.from(a.dataB64, 'base64'));
  }

  /** Topic tiles and sub-categories of the ticket form, from the panel's active intents. */
  @Get('topics')
  async topics(@Req() req: RawBodyRequest<Request>, @Query('language') language: string) {
    const panel = await this.auth.verify(req);
    return this.tickets.topics(panel, Lang.parse(language));
  }

  @Get('faq')
  async faq(
    @Req() req: RawBodyRequest<Request>,
    @Query('q') q = '',
    @Query('language') language: string,
    @Query('topic') topic?: string,
  ) {
    const panel = await this.auth.verify(req);
    return {
      articles: await this.tickets.faqSearch(
        panel,
        String(q).slice(0, 200),
        Lang.parse(language),
        topic ? String(topic).slice(0, 20) : undefined,
      ),
    };
  }

  @Post('faq/:id/view')
  @HttpCode(200)
  async faqView(@Req() req: RawBodyRequest<Request>, @Param('id') id: string) {
    const panel = await this.auth.verify(req);
    return this.tickets.faqView(panel, parseIntake(Uuid, id));
  }

  @Post('faq/:id/feedback')
  @HttpCode(200)
  async faqFeedback(@Req() req: RawBodyRequest<Request>, @Param('id') id: string) {
    const panel = await this.auth.verify(req);
    const b = parseIntake(z.object({ helpful: z.boolean() }), req.body);
    return this.tickets.faqFeedback(panel, parseIntake(Uuid, id), b.helpful);
  }
}

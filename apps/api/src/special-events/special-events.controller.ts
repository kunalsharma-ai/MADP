import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  EventId,
  SpecialEventCreate,
  SpecialEventSave,
  SpecialEventSettingsSave,
  type ConsoleEvents,
  type SpecialEventCalendar,
  type SpecialEventsView,
} from '@madp/contracts';
import { addDays, daysBetween } from '@madp/event-themes';
import type { Request } from 'express';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SpecialEvents } from './special-events.service.js';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Range = z.object({ from: Day, to: Day.optional() });
type Range = z.infer<typeof Range>;

/**
 * Special events (Kunal, 28 Dec 2026): the calendar behind the themes of every member dashboard and of this console.
 * No personal data. Every change is audited and goes to the panels at once.
 */
@Controller('special-events')
export class SpecialEventsController {
  constructor(
    private readonly events: SpecialEvents,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, targetId: string | undefined, extra: object) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `special_events.${action}`,
      targetType: 'special_event',
      targetId,
      ...extra,
    });
  }
  private canEdit(p: Principal) {
    return p.permissions.includes('content.manage');
  }

  /** The theme of the console itself: any signed-in admin. */
  @RequirePermissions('dashboard.read')
  @Get('console')
  console(): Promise<ConsoleEvents> {
    return this.events.forConsole();
  }

  @RequirePermissions('dashboard.read')
  @Get()
  view(@CurrentPrincipal() p: Principal): Promise<SpecialEventsView> {
    return this.events.view(this.canEdit(p));
  }

  /** Every dated appearance in a range, for the year view and the preview. */
  @RequirePermissions('dashboard.read')
  @Get('calendar')
  calendar(@Query(new ZodPipe(Range)) q: Range): Promise<SpecialEventCalendar> {
    const to = q.to ?? addDays(q.from, 365);
    const long = daysBetween(q.from, to);
    if (!(long >= 0 && long <= 800))
      throw new BadRequestException({ message: 'Ask for up to two years at a time' });
    return this.events.calendar(q.from, to);
  }

  @RequirePermissions('content.manage')
  @Put('settings')
  async settings(
    @Body(new ZodPipe(SpecialEventSettingsSave)) body: SpecialEventSettingsSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after } = await this.events.saveSettings(body, p.id);
    await this.log(req, 'settings.update', undefined, { reason: body.reason, before, after });
    await this.events.push();
    return this.events.view(true);
  }

  /** Reads the holiday calendars and sends the schedule to the panels now, instead of waiting for the daily round. */
  @RequirePermissions('content.manage')
  @Post('sync')
  @HttpCode(200)
  async sync(@Req() req: Request) {
    const ran = await this.events.tick(true);
    await this.log(req, 'sync.run', undefined, { metadata: { ran } });
    return this.events.view(true);
  }

  @RequirePermissions('content.manage')
  @Post()
  async create(
    @Body(new ZodPipe(SpecialEventCreate)) body: SpecialEventCreate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { theme: _, ...after } = await this.events.create(body, p.id);
    await this.log(req, 'create', after.id, { reason: body.reason, after });
    await this.events.push();
    return this.events.view(true);
  }

  @RequirePermissions('content.manage')
  @Put(':id')
  async save(
    @Param('id', new ZodPipe(EventId)) id: string,
    @Body(new ZodPipe(SpecialEventSave)) body: SpecialEventSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { before, after } = await this.events.save(id, body, p.id);
    await this.log(req, 'update', id, { reason: body.reason, before, after });
    await this.events.push();
    return this.events.view(true);
  }

  @RequirePermissions('content.manage')
  @Delete(':id')
  async remove(@Param('id', new ZodPipe(EventId)) id: string, @Req() req: Request) {
    const { theme: _, ...before } = await this.events.remove(id);
    await this.log(req, 'delete', id, { before });
    await this.events.push();
    return this.events.view(true);
  }
}

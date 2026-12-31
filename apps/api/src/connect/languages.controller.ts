import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  LU_AUDIO_BYTES,
  LuAudioAdd,
  LuAudioCheck,
  LuAudioId,
  LuBetaBody,
  LuCheckBody,
  LuCode,
  LuEntriesQuery,
  LuEntrySave,
  LuExportBody,
  LuId,
  LuIdsBody,
  LuImportBody,
  LuLanguageSave,
  LuPolicy,
  LuReportAnswer,
  LuVersion,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { rawBody } from '../common/raw-body.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DownloadApprovals, downloadReason } from '../exports/download-approvals.js';
import { Languages } from './languages.service.js';

const Id = new ZodPipe(LuId);
const Code = new ZodPipe(LuCode);
const AudioId = new ZodPipe(LuAudioId);
const ReportId = new ZodPipe(z.string().regex(/^[\w-]{6,60}$/));
const ReportsQuery = z.object({ all: z.enum(['yes', 'no']).default('no') });
const HistoryQuery = z.object({ lang: LuCode.optional() });

/**
 * Language Universe (asked for by Kunal, 31 Dec 2026). Writing, checking, publishing and files have routes of their
 * own, so each is a separate right (auth/section-routes.ts): a teacher can be given only the checking. SampConnect
 * refuses to publish what the same admin approved. Every change is audited here and in SampConnect's own history.
 */
@Controller('languages')
export class LanguagesController {
  constructor(
    private readonly lu: Languages,
    private readonly audit: AuditService,
    private readonly downloads: DownloadApprovals,
  ) {}

  private log(req: Request, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `languages.${action}`,
      targetType: 'language_universe',
      targetId,
      ...extra,
    });
  }

  @RequirePermissions('languages.read')
  @Get()
  desk(@CurrentPrincipal() p: Principal) {
    return this.lu.desk(p.id);
  }
  @RequirePermissions('languages.manage')
  @Put('policy')
  async policy(
    @Body(new ZodPipe(LuPolicy)) body: LuPolicy,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.policy(p.id, body);
    await this.log(req, 'policy', undefined, { after: r });
    return r;
  }

  // ─── languages ────────────────────────────────────────────────────────────

  private async saveLanguage(body: LuLanguageSave, isNew: boolean, p: Principal, req: Request) {
    const there = (await this.lu.desk(p.id)).languages.some((l) => l.code === body.code);
    if (isNew && there) throw new ConflictException(`“${body.code}” is there already`);
    if (!isNew && !there) throw new NotFoundException('This language is not there');
    const r = await this.lu.language(p.id, body);
    await this.log(req, isNew ? 'language.add' : 'language.edit', body.code, { after: r });
    return r;
  }
  @RequirePermissions('languages.manage')
  @Post('list')
  @HttpCode(200)
  addLanguage(
    @Body(new ZodPipe(LuLanguageSave)) body: LuLanguageSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveLanguage(body, true, p, req);
  }
  @RequirePermissions('languages.manage')
  @Put('list/:code')
  editLanguage(
    @Param('code', Code) code: string,
    @Body(new ZodPipe(LuLanguageSave)) body: LuLanguageSave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveLanguage({ ...body, code }, false, p, req);
  }
  /** A course that comes with SampConnect, as drafts. What is there already is not touched. */
  @RequirePermissions('languages.manage')
  @Post('list/:code/prepared')
  @HttpCode(200)
  async prepared(@Param('code', Code) code: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.lu.prepared(p.id, code);
    await this.log(req, 'prepared', code, { metadata: { added: r.added, wrong: r.wrong.length } });
    return r;
  }

  /** Shows a course before it is checked, with the label Beta, or hides what is not checked. */
  @RequirePermissions('languages.manage')
  @Put('list/:code/beta')
  async beta(
    @Param('code', Code) code: string,
    @Body(new ZodPipe(LuBetaBody)) { on }: z.infer<typeof LuBetaBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.beta(p.id, code, on);
    await this.log(req, on ? 'beta_on' : 'beta_off', code, {});
    return r;
  }

  // Everything of a language that is ready for the step. Three routes, because they are three rights.

  @RequirePermissions('languages.manage')
  @Post('list/:code/submit')
  @HttpCode(200)
  submitAll(@Param('code', Code) code: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.whole(req, p, code, 'review', 'submit');
  }
  @RequirePermissions('languages.manage')
  @Post('list/:code/check')
  @HttpCode(200)
  checkAll(@Param('code', Code) code: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.whole(req, p, code, 'approved', 'approve');
  }
  @RequirePermissions('languages.manage')
  @Post('list/:code/publish')
  @HttpCode(200)
  publishAll(@Param('code', Code) code: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.whole(req, p, code, 'published', 'publish');
  }
  private async whole(
    req: Request,
    p: Principal,
    code: string,
    to: 'review' | 'approved' | 'published',
    action: string,
  ) {
    const r = await this.lu.whole(p.id, code, to);
    await this.log(req, action, code, { metadata: { all: true, done: r.done, left: r.left.length } });
    return r;
  }

  // ─── lessons, words and the rest ──────────────────────────────────────────

  @RequirePermissions('languages.read')
  @Get('entries')
  list(@Query(new ZodPipe(LuEntriesQuery)) q: LuEntriesQuery, @CurrentPrincipal() p: Principal) {
    return this.lu.list(p.id, q);
  }
  @RequirePermissions('languages.read')
  @Get('entries/:id')
  one(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal) {
    return this.lu.one(p.id, id);
  }
  @RequirePermissions('languages.manage')
  @Post('entries')
  @HttpCode(200)
  async add(
    @Body(new ZodPipe(LuEntrySave)) body: LuEntrySave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const e = await this.lu.save(p.id, body);
    await this.log(req, 'entry.add', e.id);
    return e;
  }
  @RequirePermissions('languages.manage')
  @Put('entries/:id')
  async edit(
    @Param('id', Id) id: string,
    @Query(new ZodPipe(LuVersion)) q: z.infer<typeof LuVersion>,
    @Body(new ZodPipe(LuEntrySave)) body: LuEntrySave,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (`${body.lang}:${body.kind}:${body.key}` !== id || !q.version)
      throw new ConflictException('Its language, kind and key can’t be changed. Open it again.');
    const e = await this.lu.save(p.id, body, q.version);
    await this.log(req, 'entry.edit', id, { metadata: { version: e.version } });
    return e;
  }
  @RequirePermissions('languages.manage')
  @Delete('entries/:id')
  async remove(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.lu.remove(p.id, id);
    await this.log(req, 'entry.remove', id);
    return r;
  }

  // ─── the way to members ───────────────────────────────────────────────────

  private many = (ids: string[], done: number) => ({
    metadata: { asked: ids.length, done, ids: ids.slice(0, 50) },
  });
  @RequirePermissions('languages.manage')
  @Post('submit')
  @HttpCode(200)
  async submit(
    @Body(new ZodPipe(LuIdsBody)) { ids }: z.infer<typeof LuIdsBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.move(p.id, ids, 'review');
    await this.log(req, 'submit', undefined, this.many(ids, r.done));
    return r;
  }
  @RequirePermissions('languages.manage')
  @Post('check')
  @HttpCode(200)
  async check(
    @Body(new ZodPipe(LuCheckBody)) { ids, ok, note }: LuCheckBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.move(p.id, ids, ok ? 'approved' : 'draft', note);
    await this.log(req, ok ? 'approve' : 'send_back', undefined, {
      ...this.many(ids, r.done),
      reason: note || null,
    });
    return r;
  }
  @RequirePermissions('languages.manage')
  @Post('publish')
  @HttpCode(200)
  async publish(
    @Body(new ZodPipe(LuIdsBody)) { ids }: z.infer<typeof LuIdsBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.publish(p.id, ids);
    await this.log(req, 'publish', undefined, this.many(ids, r.done));
    return r;
  }
  @RequirePermissions('languages.manage')
  @Post('take-off')
  @HttpCode(200)
  async takeOff(
    @Body(new ZodPipe(LuIdsBody)) { ids }: z.infer<typeof LuIdsBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.takeOff(p.id, ids);
    await this.log(req, 'take_off', undefined, this.many(ids, r.done));
    return r;
  }

  // ─── files ────────────────────────────────────────────────────────────────

  @RequirePermissions('languages.manage')
  @SkipThrottle()
  @Post('import')
  @HttpCode(200)
  async import(
    @Body(new ZodPipe(LuImportBody)) body: LuImportBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.import(p.id, body);
    if (!body.dry)
      await this.log(req, 'import', undefined, {
        metadata: { sent: body.entries.length, added: r.added, changed: r.changed, wrong: r.wrong.length },
      });
    return r;
  }
  /** Like every download, the file waits for a second admin (exports/download-approvals.ts). */
  @RequirePermissions('languages.read', 'export.read')
  @Post('export')
  @HttpCode(202)
  async export(
    @Body(new ZodPipe(LuExportBody)) body: LuExportBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const reason = downloadReason(req);
    const pack = await this.lu.export(p.id, body);
    const what = [body.lang, body.level, body.kind].filter(Boolean).join('-');
    return this.downloads.submit(p, req, reason, {
      brand: 'all',
      dataMode: 'live',
      title: `Language Universe course: ${what}`,
      name: `language-universe-${what}.json`,
      contentType: 'application/json; charset=utf-8',
      format: 'json',
      body: `${JSON.stringify(pack, null, 1)}\n`,
      rows: pack.entries.length,
      columns: ['lang', 'kind', 'key', 'level', 'data', 'source', 'licence'],
      pii: false,
      needs: ['languages.read', 'export.read'],
      audit: {
        action: 'languages.export',
        targetType: 'language_universe',
        targetId: body.lang,
        metadata: { ...body, entries: pack.entries.length },
      },
    });
  }

  // ─── voices ───────────────────────────────────────────────────────────────

  @RequirePermissions('languages.manage')
  @Post('audio')
  @HttpCode(200)
  async addAudio(
    @Query(new ZodPipe(LuAudioAdd)) q: LuAudioAdd,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const e = await this.lu.addAudio(p.id, q, await rawBody(req, LU_AUDIO_BYTES));
    await this.log(req, 'audio.add', q.entry, { metadata: { kind: q.kind, speaker: q.speaker } });
    return e;
  }
  @RequirePermissions('languages.read')
  @SkipThrottle()
  @Get('audio/:id')
  async audio(@Param('id', AudioId) id: string, @CurrentPrincipal() p: Principal, @Res() res: Response) {
    const a = await this.lu.audio(p.id, id);
    res
      .set('content-type', a.type)
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, no-store')
      .end(a.bytes);
  }
  @RequirePermissions('languages.manage')
  @Patch('audio/:id')
  async checkAudio(
    @Param('id', AudioId) id: string,
    @Body(new ZodPipe(LuAudioCheck)) { ok }: z.infer<typeof LuAudioCheck>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const e = await this.lu.checkAudio(p.id, id, ok);
    await this.log(req, ok ? 'audio.approve' : 'audio.stop', e.id, { metadata: { recording: id } });
    return e;
  }
  @RequirePermissions('languages.manage')
  @Delete('audio/:id')
  async dropAudio(@Param('id', AudioId) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const e = await this.lu.dropAudio(p.id, id);
    await this.log(req, 'audio.remove', e.id, { metadata: { recording: id } });
    return e;
  }

  // ─── corrections and history ──────────────────────────────────────────────

  @RequirePermissions('languages.read')
  @Get('reports')
  reports(
    @Query(new ZodPipe(ReportsQuery)) q: z.infer<typeof ReportsQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.lu.reports(p.id, q.all === 'yes');
  }
  @RequirePermissions('languages.manage')
  @Patch('reports/:id')
  async answer(
    @Param('id', ReportId) id: string,
    @Body(new ZodPipe(LuReportAnswer)) body: LuReportAnswer,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lu.answer(p.id, id, body);
    await this.log(req, body.open ? 'report.open' : 'report.settle', id, { reason: body.answer || null });
    return r;
  }
  @RequirePermissions('languages.read')
  @Get('history')
  history(
    @Query(new ZodPipe(HistoryQuery)) q: z.infer<typeof HistoryQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.lu.history(p.id, q.lang);
  }
}

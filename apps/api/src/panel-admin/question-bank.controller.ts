import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  NotImplementedException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import {
  AboutYouPrimarySave,
  AboutYouSave,
  BankFile,
  MissingTranslations,
  OptionsSet,
  OptionAdd,
  OptionChange,
  OptionRetire,
  ProfileCreate,
  ProfilePromptSave,
  TranslationSet,
  VersionAction,
  VersionCreate,
  ProfileUpdate,
  QuestionCreate,
  QuestionUpdate,
  type AboutYouLock,
  type AboutYouView,
  type BankOverview,
  type BrandSelection,
  type PanelCode,
  type ProfilePromptView,
} from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import type { Request } from 'express';
import { BrandScoped, CurrentBrand, CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { hasOn } from '../auth/access.js';
import { AuditService } from '../audit/audit.service.js';
import { DownloadApprovals, downloadReason } from '../exports/download-approvals.js';
import { PanelAdminService } from './panel-admin.service.js';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { bankToXlsx, xlsxToBank } from './bank-workbook.js';
import { lockSegments, primaryWrites, type PanelProfile } from './about-you-lock.js';

const QuestionName = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{0,79}$/, 'a question key');
const ProfileId = z.string().regex(/^[a-f0-9]{24}$/i, 'a profile id');
const OptionId = z.string().regex(/^[a-f0-9]{24}$/i, 'an answer id');
const ListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const OptionsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
/** Above this many answers the question page gets a sample and pages through the rest (a city list has ~129k). */
const EDITOR_MAX_OPTIONS = 2000;
const EDITOR_SAMPLE = 300;
const OPTIONS_PAGE = 50;
type Row = Record<string, unknown>;
const VersionNumber = z.coerce.number().int().min(1).max(1_000_000);
const ImportQuery = z.object({ dryRun: z.enum(['0', '1']).default('1') });
/** An .xlsx file, base64 in JSON (the import route's large-body parser allows 25 MB). */
const WorkbookUpload = z.object({
  file: z
    .string()
    .max(25 * 1024 * 1024)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'base64'),
});
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
type Change = { before: Record<string, unknown> | null; after: Record<string, unknown> };

/**
 * Question bank and profiles (super admin spec modules 3 and 4) for the brand picked in the switcher. Every write is
 * audited with old and new values. Imports are dry runs unless dryRun=0 (qb.publish); teen guardrails are enforced by
 * the panel backend and its refusal comes back as 422.
 */
@Controller('panel')
@BrandScoped()
export class QuestionBankController {
  constructor(
    private readonly panel: PanelAdminService,
    private readonly audit: AuditService,
    private readonly registry: ConnectorRegistry,
    private readonly downloads: DownloadApprovals,
  ) {}

  private log(
    req: Request,
    brand: PanelCode,
    action: string,
    targetType: string,
    targetId: string | undefined,
    extra: Partial<Parameters<AuditService['record']>[0]> = {},
  ) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action,
      panel: brand,
      targetType,
      targetId,
      ...extra,
    });
  }

  @RequirePermissions('qb.read')
  @Get('questions')
  questions(
    @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.questions, q);
  }

  @RequirePermissions('qb.read')
  @Get('questions/:name')
  async question(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    const { data: q } = await this.panel.cachedRead<Row & { options?: Row[] }>(
      b as PanelCode,
      p.id,
      R.question(name),
    );
    const options = Array.isArray(q.options) ? q.options : [];
    // whether this panel's build takes one answer at a time (contract 1.10.0); the long-list editor says so if not
    const oneAnswer = this.panel.offers(b as PanelCode, 'admin.question_bank.option');
    // A city list has about 129k answers: the page gets the first few and reads the rest page by page.
    if (options.length <= EDITOR_MAX_OPTIONS) return { ...q, oneAnswer };
    return { ...q, options: options.slice(0, EDITOR_SAMPLE), optionsTotal: options.length, oneAnswer };
  }

  /** One page of a question's answers, optionally only those whose value or wording has `q`. For very long lists. */
  @RequirePermissions('qb.read')
  @Get('questions/:name/options')
  async questionOptions(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Query(new ZodPipe(OptionsQuery)) query: z.infer<typeof OptionsQuery>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    const { data: q } = await this.panel.cachedRead<Row & { options?: Row[] }>(
      b as PanelCode,
      p.id,
      R.question(name),
      undefined,
      {
        freshMs: 60_000,
      },
    );
    const all = (Array.isArray(q.options) ? q.options : []).filter((o) => o.isActive !== false);
    const w = query.q?.toLowerCase();
    const hits = w
      ? all.filter((o) => `${String(o.value ?? '')} ${String(o.label ?? '')}`.toLowerCase().includes(w))
      : all;
    const pages = Math.max(1, Math.ceil(hits.length / OPTIONS_PAGE));
    const page = Math.min(query.page, pages);
    return {
      total: all.length,
      matched: hits.length,
      page,
      pages,
      oneAnswer: this.panel.offers(b as PanelCode, 'admin.question_bank.option'),
      canEdit: hasOn(p, b as PanelCode, ['qb.edit']),
      items: hits.slice((page - 1) * OPTIONS_PAGE, page * OPTIONS_PAGE).map((o) => ({
        id: typeof o.id === 'string' ? o.id : null,
        value: String(o.value ?? ''),
        label: String(o.label ?? o.value ?? ''),
        parentValue: Array.isArray(o.parentValue) ? o.parentValue.map(String) : [],
        isExclusive: o.isExclusive === true,
      })),
    };
  }

  // ---- one answer at a time (contract 1.10.0, admin.question_bank.option) ------------------------------------------
  // For lists too long to send whole (city ~129k). Only that answer is sent and written; every change needs a reason
  // and is audited. A panel build without 1.10.0 answers 501 capability_not_supported before anything is sent.
  @RequirePermissions('qb.edit')
  @Post('questions/:name/options')
  async addOption(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Body(new ZodPipe(OptionAdd)) body: OptionAdd,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...option } = body;
    const r = await this.panel.call<Change & { id: string; restored?: boolean }>(
      brand,
      p.id,
      'POST',
      R.questionOptionAdd(name),
      undefined,
      { ...option, reason },
    );
    await this.log(req, brand, 'qb.option.add', 'question', name, {
      before: null,
      after: r.after,
      reason,
      metadata: { optionId: r.id, value: option.value, restored: r.restored === true },
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Put('questions/:name/options/:id')
  async changeOption(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Param('id', new ZodPipe(OptionId)) id: string,
    @Body(new ZodPipe(OptionChange)) body: OptionChange,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...patch } = body;
    const r = await this.panel.call<Change & { id: string; value?: string }>(
      brand,
      p.id,
      'PUT',
      R.questionOption(name, id),
      undefined,
      { ...patch, reason },
    );
    await this.log(req, brand, 'qb.option.update', 'question', name, {
      before: r.before,
      after: r.after,
      reason,
      metadata: { optionId: id, value: r.value ?? null },
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Post('questions/:name/options/:id/retire')
  async retireOption(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Param('id', new ZodPipe(OptionId)) id: string,
    @Body(new ZodPipe(OptionRetire)) body: OptionRetire,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change & { id: string; value?: string }>(
      brand,
      p.id,
      'POST',
      R.questionOptionRetire(name, id),
      undefined,
      { reason: body.reason },
    );
    await this.log(req, brand, 'qb.option.retire', 'question', name, {
      before: r.before,
      after: r.after,
      reason: body.reason,
      metadata: { optionId: id, value: r.value ?? null },
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Post('questions')
  async createQuestion(
    @Body(new ZodPipe(QuestionCreate)) body: QuestionCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...q } = body;
    const r = await this.panel.call<Change & { id: string }>(brand, p.id, 'POST', R.questions, undefined, q);
    await this.log(req, brand, 'qb.question.create', 'question', q.name, {
      after: r.after,
      reason: reason ?? null,
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Put('questions/:name')
  async updateQuestion(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Body(new ZodPipe(QuestionUpdate)) body: QuestionUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...patch } = body;
    const r = await this.panel.call<Change>(brand, p.id, 'PUT', R.question(name), undefined, patch);
    await this.log(req, brand, 'qb.question.update', 'question', name, {
      before: r.before,
      after: r.after,
      reason: reason ?? null,
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Put('questions/:name/options')
  async setOptions(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Body(new ZodPipe(OptionsSet)) body: OptionsSet,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<Change & { added: number; retired: number }>(
      brand,
      p.id,
      'PUT',
      R.questionOptions(name),
      undefined,
      { options: body.options },
    );
    await this.log(req, brand, 'qb.options.set', 'question', name, {
      before: r.before,
      after: r.after,
      reason: body.reason ?? null,
      metadata: { added: r.added, retired: r.retired },
    });
    return r;
  }

  // ---- versions: draft -> review -> published by a second admin (four eyes is enforced by the panel) ---------------
  @RequirePermissions('qb.read')
  @Get('qb/versions')
  versions(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.qbVersions);
  }

  @RequirePermissions('qb.read')
  @Get('qb/versions/:number')
  version(
    @Param('number', new ZodPipe(VersionNumber)) n: number,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.qbVersion(n));
  }

  @RequirePermissions('qb.edit')
  @Post('qb/versions')
  async createVersion(
    @Body(new ZodPipe(VersionCreate)) body: VersionCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const r = await this.panel.call<{ number: number; counts?: unknown; diff?: unknown }>(
      brand,
      p.id,
      'POST',
      R.qbVersions,
      undefined,
      body,
    );
    await this.log(req, brand, 'qb.version.create', 'qb_version', String(r.number), {
      after: { status: 'draft' },
      metadata: { counts: r.counts, diff: r.diff, note: body.note ?? null },
    });
    return r;
  }

  /** review needs qb.edit; publish and discard need qb.publish. The admin who drafted or reviewed can't publish. */
  @RequirePermissions('qb.edit')
  @Post('qb/versions/:number/:action')
  async moveVersion(
    @Param('number', new ZodPipe(VersionNumber)) n: number,
    @Param('action', new ZodPipe(VersionAction)) action: VersionAction,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    if (action !== 'review' && !(p.brandPermissions[brand] ?? []).includes('qb.publish'))
      PanelAdminService.forbidden();
    const r = await this.panel.call<Change>(brand, p.id, 'POST', R.qbVersionAction(n, action));
    await this.log(req, brand, `qb.version.${action}`, 'qb_version', String(n), {
      before: r.before,
      after: r.after,
    });
    return r;
  }

  @RequirePermissions('qb.edit')
  @Put('questions/:name/translations')
  async translate(
    @Param('name', new ZodPipe(QuestionName)) name: string,
    @Body(new ZodPipe(TranslationSet)) body: TranslationSet,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    // The panel takes options as { value: label }; it refuses teen guardrail words on questions teens can see (422).
    const { options, ...rest } = body;
    const r = await this.panel.call<Change & { optionsSet?: number }>(
      brand,
      p.id,
      'PUT',
      R.questionTranslations(name),
      undefined,
      {
        ...rest,
        ...(options ? { options: Object.fromEntries(options.map((o) => [o.value, o.label])) } : {}),
      },
    );
    await this.log(req, brand, 'qb.translation.set', 'question', name, {
      before: r.before,
      after: r.after,
      metadata: { lang: body.lang, options: options?.length ?? 0, optionsSet: r.optionsSet ?? 0 },
    });
    return r;
  }

  @RequirePermissions('qb.read')
  @Get('qb/translations/missing')
  missing(
    @Query(new ZodPipe(MissingTranslations)) q: MissingTranslations,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.missingTranslations, q);
  }

  @RequirePermissions('qb.read')
  @Get('qb/rules/check')
  rules(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.qbRulesCheck);
  }

  /**
   * The whole bank summed up for the Question bank screen: every question with its folder, option count, languages,
   * profiles and problems, plus the counts for the tiles. Questions only, no member data, so not audited as an export.
   */
  @RequirePermissions('qb.read')
  @Get('qb/overview')
  @Header('cache-control', 'no-store')
  async overview(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal): Promise<BankOverview> {
    // The export carries every option (about 300k on a real bank), so MADP keeps only this summary of it. After the
    // first load the screen gets the last copy at once; a newer one is read in the background after any change.
    const s = await this.panel.bankSummary(b as PanelCode, p.id);
    return { ...s.overview, asOf: new Date(s.at).toISOString(), refreshing: s.refreshing };
  }

  /** The whole bank as JSON, in today's Profile / Question / Option export shape. Waits for a second admin. */
  @RequirePermissions('qb.read')
  @Get('qb/export')
  @HttpCode(202)
  export(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.bankFile(b as PanelCode, p, req, 'json');
  }

  /** The same export as an Excel workbook (Profile, Question and Option sheets, plus About). */
  @RequirePermissions('qb.read')
  @Get('qb/export/xlsx')
  @HttpCode(202)
  exportXlsx(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.bankFile(b as PanelCode, p, req, 'xlsx');
  }

  private async bankFile(brand: PanelCode, p: Principal, req: Request, format: 'json' | 'xlsx') {
    const reason = downloadReason(req);
    const r = await this.panel.bankExport<{
      exportedAt?: string;
      counts?: unknown;
      Profile?: Record<string, unknown>[];
      Question?: Record<string, unknown>[];
      Option?: Record<string, unknown>[];
    }>(brand, p.id);
    const dataMode = this.registry.get(brand).dataMode;
    return this.downloads.submit(p, req, reason, {
      brand,
      dataMode,
      title: 'Whole question bank',
      name: `question-bank-${brand}${dataMode === 'demo' ? '-DEMO' : ''}-${new Date().toISOString().slice(0, 10)}.${format}`,
      contentType: format === 'xlsx' ? XLSX : 'application/json',
      format,
      body: format === 'xlsx' ? await bankToXlsx(r, { brand, dataMode }) : JSON.stringify(r),
      rows: r.Question?.length ?? null,
      columns: ['Profile', 'Question', 'Option'],
      pii: false,
      needs: ['qb.read'],
      audit: {
        action: 'qb.export',
        targetType: 'question_bank',
        targetId: brand,
        metadata: { counts: r.counts, format, dataMode },
      },
    });
  }

  /** Dry run (qb.edit) shows adds, changes, duplicates and refusals; writing (dryRun=0) needs qb.publish. */
  @RequirePermissions('qb.edit')
  @Post('qb/import')
  import(
    @Query(new ZodPipe(ImportQuery)) q: z.infer<typeof ImportQuery>,
    @Body(new ZodPipe(BankFile)) body: BankFile,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.runImport(b as PanelCode, q.dryRun === '0', body, p, req, 'json');
  }

  /**
   * The same import from an Excel workbook (as exported above). The workbook is read in MADP and goes to the panel's
   * import as the same JSON, so the dry run, guardrails and qb.publish rule are the same. A file with problems
   * (formulas, broken JSON cells) is refused before anything reaches the panel.
   */
  @RequirePermissions('qb.edit')
  @Post('qb/import/xlsx')
  async importXlsx(
    @Query(new ZodPipe(ImportQuery)) q: z.infer<typeof ImportQuery>,
    @Body(new ZodPipe(WorkbookUpload)) body: z.infer<typeof WorkbookUpload>,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const { bank, problems } = await xlsxToBank(Buffer.from(body.file, 'base64'));
    if (problems.length)
      throw new BadRequestException({
        message: 'The workbook needs fixing before import',
        problems: problems.slice(0, 50),
      });
    const parsed = BankFile.safeParse(bank);
    if (!parsed.success)
      throw new BadRequestException({
        message: 'The workbook is not in the bank shape',
        problems: parsed.error.issues.slice(0, 20).map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    return this.runImport(b as PanelCode, q.dryRun === '0', parsed.data, p, req, 'xlsx');
  }

  private async runImport(
    brand: PanelCode,
    write: boolean,
    body: BankFile,
    p: Principal,
    req: Request,
    format: 'json' | 'xlsx',
  ) {
    if (write && !(p.brandPermissions[brand] ?? []).includes('qb.publish')) PanelAdminService.forbidden();
    const r = await this.panel.call<Record<string, unknown>>(
      brand,
      p.id,
      'POST',
      R.qbImport,
      { dryRun: write ? 0 : 1 },
      body,
    );
    await this.log(req, brand, write ? 'qb.import' : 'qb.import.dry_run', 'question_bank', brand, {
      metadata: {
        format,
        counts: r.counts,
        questions: r.questions,
        options: r.options,
        profiles: r.profiles,
        ok: r.ok,
      },
    });
    return r;
  }

  @RequirePermissions('qb.read')
  @Get('profiles')
  profiles(
    @Query(new ZodPipe(z.object({ category: z.string().trim().max(40).optional() })))
    q: { category?: string },
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.profiles, q);
  }

  /** What the Profiles and Question bank screens may offer on this panel: its build (contract 1.10.0) and the admin. */
  @RequirePermissions('qb.read')
  @Get('qb/features')
  features(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    return {
      profileCreate: this.panel.offers(brand, 'admin.profiles.create'),
      oneAnswer: this.panel.offers(brand, 'admin.question_bank.option'),
      canCreateProfile: hasOn(p, brand, ['profiles.manage']),
      canEditAnswers: hasOn(p, brand, ['qb.edit']),
    };
  }

  /**
   * A new profile (contract 1.10.0, admin.profiles.create). The panel creates it switched off and empty, so members
   * see nothing yet: its questions go in through the questionnaire builder, which a second admin approves, and it is
   * switched on from Profiles afterwards. Needs a reason and is audited.
   */
  @RequirePermissions('profiles.manage')
  @Post('profiles')
  async createProfile(
    @Body(new ZodPipe(ProfileCreate)) body: ProfileCreate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...profile } = body;
    const r = await this.panel.call<Change & { id: string }>(
      brand,
      p.id,
      'POST',
      R.profileCreate,
      undefined,
      {
        ...profile,
        reason,
      },
    );
    await this.log(req, brand, 'qb.profile.create', 'profile', r.id, {
      before: null,
      after: r.after,
      reason,
      metadata: { slug: profile.slug, category: profile.category },
    });
    return r;
  }

  @RequirePermissions('qb.read')
  @Get('profiles/completion')
  completion(
    @Query(new ZodPipe(z.object({ category: z.string().trim().max(40).optional() })))
    q: { category?: string },
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.panel.call(b as PanelCode, p.id, 'GET', R.profileCompletion, q);
  }

  @RequirePermissions('profiles.manage')
  @Put('profiles/:id')
  async updateProfile(
    @Param('id', new ZodPipe(ProfileId)) id: string,
    @Body(new ZodPipe(ProfileUpdate)) body: ProfileUpdate,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const { reason, ...patch } = body;
    const r = await this.panel.call<Change>(brand, p.id, 'PUT', R.profile(id), undefined, patch);
    await this.log(req, brand, 'qb.profile.update', 'profile', id, {
      before: r.before,
      after: r.after,
      reason: reason ?? null,
    });
    return r;
  }

  /**
   * The About You lock (MFR#122): which profiles a member finishes before surveys and the other profiles open. The
   * panel enforces it on survey links and its member API; MADP only shows and changes the list.
   */
  @RequirePermissions('qb.read')
  @Get('about-you')
  async aboutYou(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    const r = await this.panel.call<AboutYouView>(brand, p.id, 'GET', R.aboutYou);
    return { ...r, canEdit: hasOn(p, brand, ['profiles.manage']) };
  }

  /**
   * The About You lock as members get it, on every panel: the primary flags of each segment's profiles (MFR, T2O and
   * MHO all lock with those). MFR's About You list only counts for a segment with no flag, so it is read when the panel
   * offers it (T2O and MHO don't: their lock is on the member screen only).
   */
  @RequirePermissions('qb.read')
  @Get('about-you/lock')
  async aboutYouLock(
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
  ): Promise<AboutYouLock> {
    const brand = b as PanelCode;
    const [profiles, list] = await Promise.all([
      this.panel.call<PanelProfile[]>(brand, p.id, 'GET', R.profiles),
      this.panel.call<AboutYouView>(brand, p.id, 'GET', R.aboutYou).catch((e: unknown) => {
        if (e instanceof NotFoundException || e instanceof NotImplementedException) return null;
        throw e;
      }),
    ]);
    return {
      segments: lockSegments(Array.isArray(profiles) ? profiles : [], list),
      serverLock: list !== null,
      canEdit: hasOn(p, brand, ['profiles.manage']),
    };
  }

  /**
   * Sets which profiles of one segment a member finishes first: the ticked ones get the primary flag, every other live
   * profile of the segment gets it cleared (written explicitly, because on T2O and MHO an unset flag can still count).
   */
  @RequirePermissions('profiles.manage')
  @Put('about-you/primary')
  async saveAboutYouPrimary(
    @Body(new ZodPipe(AboutYouPrimarySave)) body: AboutYouPrimarySave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const profiles = await this.panel.call<PanelProfile[]>(brand, p.id, 'GET', R.profiles);
    const plan = primaryWrites(Array.isArray(profiles) ? profiles : [], body.category, body.ids);
    if ('error' in plan) throw new BadRequestException({ code: 'invalid_value', message: plan.error });
    const before = plan.writes.map((w) => ({
      slug: w.slug,
      isPrimary: profiles.find((x) => x.id === w.id)?.isPrimary === true,
    }));
    const failed: string[] = [];
    // a segment has a few dozen profiles at most; four at a time keeps well inside the gateway's time limit
    for (let i = 0; i < plan.writes.length; i += 4) {
      await Promise.all(
        plan.writes.slice(i, i + 4).map((w) =>
          this.panel
            .call(brand, p.id, 'PUT', R.profile(w.id), undefined, { isPrimary: w.isPrimary })
            .catch((e: unknown) => {
              failed.push(`${w.slug}: ${e instanceof Error ? e.message : 'failed'}`);
            }),
        ),
      );
    }
    await this.log(req, brand, 'qb.about_you.primary', 'about_you', body.category, {
      reason: body.reason,
      metadata: {
        category: body.category,
        before: before.filter((x) => x.isPrimary).map((x) => x.slug),
        after: plan.writes.filter((w) => w.isPrimary).map((w) => w.slug),
        ...(failed.length ? { failed } : {}),
      },
    });
    if (failed.length)
      throw new BadGatewayException({
        code: 'about_you_primary',
        message: `${plan.writes.length - failed.length} of ${plan.writes.length} profiles were saved; ${failed.length} failed (${failed[0]}). Save again to retry.`,
      });
    return { ok: true, first: plan.writes.filter((w) => w.isPrimary).map((w) => w.slug) };
  }

  @RequirePermissions('profiles.manage')
  @Put('about-you')
  async saveAboutYou(
    @Body(new ZodPipe(AboutYouSave)) body: AboutYouSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const before = await this.panel.call<AboutYouView>(brand, p.id, 'GET', R.aboutYou);
    const after = await this.panel.call<AboutYouView>(brand, p.id, 'PUT', R.aboutYou, undefined, body);
    await this.log(req, brand, 'qb.about_you.update', 'about_you', brand, {
      metadata: {
        reason: body.reason,
        before: { saved: before.saved, groups: before.groups, byCategory: before.byCategory },
        after: { saved: after.saved, groups: after.groups, byCategory: after.byCategory },
      },
    });
    return after;
  }

  /**
   * The "please complete your profile" pop-up members see at login (contract 1.16.0): switches per segment, words, days
   * and counts. The panel decides who sees it; a panel without it answers 501.
   */
  @RequirePermissions('qb.read')
  @Get('profile-prompt')
  async profilePrompt(@CurrentBrand() b: BrandSelection, @CurrentPrincipal() p: Principal) {
    const brand = b as PanelCode;
    const r = await this.panel.call<ProfilePromptView>(brand, p.id, 'GET', R.profilePrompt);
    return { ...r, canEdit: hasOn(p, brand, ['profiles.manage']) };
  }

  @RequirePermissions('profiles.manage')
  @Put('profile-prompt')
  async saveProfilePrompt(
    @Body(new ZodPipe(ProfilePromptSave)) body: ProfilePromptSave,
    @CurrentBrand() b: BrandSelection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const brand = b as PanelCode;
    const settings = (v: ProfilePromptView) => ({
      on: v.segments.filter((s) => s.on).map((s) => s.category),
      title: v.title,
      message: v.message,
      button: v.button,
      gapDays: v.gapDays,
      laterDays: v.laterDays,
    });
    const before = await this.panel.call<ProfilePromptView>(brand, p.id, 'GET', R.profilePrompt);
    const after = await this.panel.call<ProfilePromptView>(
      brand,
      p.id,
      'PUT',
      R.profilePrompt,
      undefined,
      body,
    );
    await this.log(req, brand, 'qb.profile_prompt.update', 'profile_prompt', brand, {
      reason: body.reason,
      before: settings(before),
      after: settings(after),
    });
    return { ...after, canEdit: true };
  }
}

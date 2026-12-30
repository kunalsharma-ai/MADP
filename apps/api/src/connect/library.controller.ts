import {
  BadRequestException,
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
  LIBRARY_COLLECTIONS_MOST,
  LIBRARY_PIECE_BYTES,
  LIBRARY_STEPS,
  LibraryAdd,
  LibraryAgeSave,
  LibraryAid,
  LibraryBookId,
  LibraryBookInput,
  LibraryBooksQuery,
  LibraryBulk,
  LibraryCollection,
  LibraryGenreSave,
  LibraryLangSave,
  LibraryMoveBody,
  LibraryPagesDone,
  LibraryPictureAdd,
  LibraryPictureEdit,
  LibraryReportAnswer,
  LibraryTemplate,
  type LibraryShelfKind,
  type LibraryStep,
} from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import type { Principal } from '../auth/auth.types.js';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators.js';
import { rawBody } from '../common/raw-body.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Library } from './library.service.js';

const Id = new ZodPipe(LibraryBookId);
const Num = new ZodPipe(z.coerce.number().int().min(0).max(5000));
const Set_ = z.string().regex(/^[\w-]{6,60}$/);
const SetQuery = z.object({ set: Set_ });
const FileQuery = z.object({
  format: z.enum(['epub', 'html']),
  set: Set_,
  of: z.coerce.number().int().min(1).max(200),
});
const ReportsQuery = z.object({ open: z.enum(['yes', 'no']).default('yes') });
const HistoryQuery = z.object({
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(0).max(1000).default(0),
});
const CardsBody = z.object({ on: z.boolean() }).strict();
const OrderBody = z.object({ ids: z.array(LibraryBookId).max(LIBRARY_COLLECTIONS_MOST) }).strict();

/**
 * Digital Library Management (Kunal, 29 Dec 2026). Each step has a route of its own, so "may upload", "may publish" and
 * "may remove" are separate rights (auth/section-routes.ts). Every change is audited here, and in the library's own
 * history. The books are not personal data; a report shows its words, never who wrote it.
 */
@Controller('library')
export class LibraryController {
  constructor(
    private readonly lib: Library,
    private readonly audit: AuditService,
  ) {}

  private log(req: Request, action: string, targetId?: string, extra: object = {}) {
    return this.audit.record({
      ...AuditService.fromRequest(req),
      action: `library.${action}`,
      targetType: 'library',
      targetId,
      ...extra,
    });
  }

  @RequirePermissions('library.read')
  @Get()
  desk(@CurrentPrincipal() p: Principal) {
    return this.lib.desk(p.id);
  }

  // ─── books ────────────────────────────────────────────────────────────────

  @RequirePermissions('library.read')
  @Get('books')
  list(@Query(new ZodPipe(LibraryBooksQuery)) q: LibraryBooksQuery, @CurrentPrincipal() p: Principal) {
    return this.lib.list(p.id, q);
  }
  @RequirePermissions('library.manage')
  @Post('books')
  @HttpCode(200)
  async add(
    @Body(new ZodPipe(LibraryAdd)) body: z.infer<typeof LibraryAdd>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const b = await this.lib.add(p.id, body);
    await this.log(req, 'book.add', b.id, { metadata: { title: b.title, lang: b.lang } });
    return b;
  }
  @RequirePermissions('library.manage')
  @Post('bulk')
  @HttpCode(200)
  async bulk(
    @Body(new ZodPipe(LibraryBulk)) body: z.infer<typeof LibraryBulk>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.bulk(p.id, body);
    if (!body.dry)
      await this.log(req, 'book.bulk', undefined, { metadata: { sent: body.books.length, added: r.added } });
    return r;
  }

  private async step(step: LibraryStep, body: LibraryMoveBody, p: Principal, req: Request) {
    if (!(LIBRARY_STEPS[step] as readonly string[]).includes(body.to))
      throw new BadRequestException(`Use another address for "${body.to}"`);
    const r = await this.lib.move(p.id, body);
    await this.log(req, `book.${body.to}`, body.ids.length === 1 ? body.ids[0] : undefined, {
      reason: body.note || undefined,
      metadata: { moved: r.moved, stayed: r.stayed.length, at: body.at },
    });
    return r;
  }
  @RequirePermissions('library.manage')
  @Post('submit')
  @HttpCode(200)
  submit(
    @Body(new ZodPipe(LibraryMoveBody)) b: LibraryMoveBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.step('submit', b, p, req);
  }
  @RequirePermissions('library.manage')
  @Post('publish')
  @HttpCode(200)
  publish(
    @Body(new ZodPipe(LibraryMoveBody)) b: LibraryMoveBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.step('publish', b, p, req);
  }
  @RequirePermissions('library.manage')
  @Post('remove')
  @HttpCode(200)
  remove(
    @Body(new ZodPipe(LibraryMoveBody)) b: LibraryMoveBody,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.step('remove', b, p, req);
  }

  @RequirePermissions('library.read')
  @Get('books/:id')
  book(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal) {
    return this.lib.book(p.id, id);
  }
  @RequirePermissions('library.manage')
  @Patch('books/:id')
  async edit(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryBookInput)) body: LibraryBookInput,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const b = await this.lib.edit(p.id, id, body);
    await this.log(req, 'book.edit', id, { after: body });
    return b;
  }
  @RequirePermissions('library.read')
  @Get('books/:id/parts/:n')
  part(@Param('id', Id) id: string, @Param('n', Num) n: number, @CurrentPrincipal() p: Principal) {
    return this.lib.part(p.id, id, n);
  }

  /** What readers see after a chapter. The book's own text can't be changed here. */
  @RequirePermissions('library.manage')
  @Put('books/:id/parts/:n/aid')
  async aid(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Body(new ZodPipe(LibraryAid)) body: LibraryAid,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const b = await this.lib.aid(p.id, id, n, body);
    await this.log(req, 'book.keypoints', id, { metadata: { chapter: n + 1 }, after: body });
    return b;
  }

  // ─── pictures between the paragraphs ──────────────────────────────────────

  /** The picture itself; readers see it once the next step says where it stands and what it shows. */
  @RequirePermissions('library.manage')
  @Post('books/:id/art')
  @HttpCode(200)
  async keepPicture(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.lib.keepPicture(p.id, id, await rawBody(req, LIBRARY_PIECE_BYTES + 100_000));
  }
  @RequirePermissions('library.manage')
  @Post('books/:id/parts/:n/art')
  @HttpCode(200)
  async addPicture(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Body(new ZodPipe(LibraryPictureAdd)) body: LibraryPictureAdd,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.addPicture(p.id, id, n, body);
    await this.log(req, body.instead ? 'book.picture.replace' : 'book.picture.add', id, {
      metadata: { chapter: n + 1 },
      after: body,
    });
    return r;
  }
  @RequirePermissions('library.manage')
  @Patch('books/:id/parts/:n/art/:pic')
  async editPicture(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Param('pic', Id) pic: string,
    @Body(new ZodPipe(LibraryPictureEdit)) body: LibraryPictureEdit,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.editPicture(p.id, id, n, pic, body);
    await this.log(req, 'book.picture.edit', id, { metadata: { chapter: n + 1, picture: pic }, after: body });
    return r;
  }
  @RequirePermissions('library.manage')
  @Delete('books/:id/parts/:n/art/:pic')
  async dropPicture(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Param('pic', Id) pic: string,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.dropPicture(p.id, id, n, pic);
    await this.log(req, 'book.picture.remove', id, { metadata: { chapter: n + 1, picture: pic } });
    return r;
  }
  /** Cards with the book's own lines, names and dates, on or off for one book. */
  @RequirePermissions('library.manage')
  @Put('books/:id/cards')
  async cards(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(CardsBody)) body: z.infer<typeof CardsBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const b = await this.lib.cards(p.id, id, body.on);
    await this.log(req, 'book.cards', id, { after: body });
    return b;
  }

  // ─── files ────────────────────────────────────────────────────────────────

  @RequirePermissions('library.manage')
  // Counted per address, and the console is one address: a comic has hundreds of pages, a list a hundred covers.
  @SkipThrottle()
  @Post('books/:id/pieces/:n')
  @HttpCode(200)
  async piece(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Query(new ZodPipe(SetQuery)) q: z.infer<typeof SetQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.lib.piece(p.id, id, n, q.set, await rawBody(req, LIBRARY_PIECE_BYTES + 100_000));
  }
  @RequirePermissions('library.manage')
  @Post('books/:id/file')
  @HttpCode(200)
  async file(
    @Param('id', Id) id: string,
    @Query(new ZodPipe(FileQuery)) q: z.infer<typeof FileQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.file(p.id, id, q.format, q.set, q.of);
    await this.log(req, 'book.file', id, { metadata: { format: q.format, chapters: r.book.parts } });
    return r;
  }
  @RequirePermissions('library.manage')
  @SkipThrottle()
  @Post('books/:id/pages/:n')
  @HttpCode(200)
  async picturePage(
    @Param('id', Id) id: string,
    @Param('n', Num) n: number,
    @Query(new ZodPipe(SetQuery)) q: z.infer<typeof SetQuery>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.lib.picturePage(p.id, id, n, q.set, await rawBody(req, LIBRARY_PIECE_BYTES + 100_000));
  }
  @RequirePermissions('library.manage')
  @Post('books/:id/pages')
  @HttpCode(200)
  async pagesDone(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryPagesDone)) body: z.infer<typeof LibraryPagesDone>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const b = await this.lib.pagesDone(p.id, id, body);
    await this.log(req, 'book.pages', id, { metadata: { pages: body.count } });
    return b;
  }
  @RequirePermissions('library.manage')
  @Post('books/:id/cover')
  @HttpCode(200)
  async cover(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const b = await this.lib.cover(p.id, id, await rawBody(req, LIBRARY_PIECE_BYTES + 100_000));
    await this.log(req, 'book.cover', id);
    return b;
  }
  @RequirePermissions('library.manage')
  @Delete('books/:id/cover')
  async noCover(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const b = await this.lib.cover(p.id, id, null);
    await this.log(req, 'book.cover.remove', id);
    return b;
  }
  /** A cover or a page for MADP's own screens, which load nothing from other sites. */
  @RequirePermissions('library.read')
  @SkipThrottle()
  @Get('pictures/:id')
  async picture(@Param('id', Id) id: string, @Res() res: Response) {
    const m = await this.lib.picture(id);
    res
      .set('content-type', m.type)
      .set('x-content-type-options', 'nosniff')
      .set('cache-control', 'private, max-age=86400')
      .end(m.bytes);
  }

  // ─── languages, genres, age groups ────────────────────────────────────────

  private async saveShelf(
    kind: LibraryShelfKind,
    id: string,
    body: object,
    isNew: boolean,
    p: Principal,
    req: Request,
  ) {
    const there = (await this.lib.desk(p.id))[kind].some((x) => x.id === id);
    if (isNew && there) throw new ConflictException(`“${id}” is there already`);
    if (!isNew && !there) throw new NotFoundException('This one is not there any more');
    const r = await this.lib.saveShelf(p.id, kind, id, body);
    await this.log(req, `${kind}.${isNew ? 'add' : 'edit'}`, id, { after: body });
    return r;
  }
  private async dropShelf(kind: LibraryShelfKind, id: string, p: Principal, req: Request) {
    const r = await this.lib.dropShelf(p.id, kind, id).catch((e: unknown) => {
      if (e instanceof NotFoundException)
        throw new ConflictException('This one comes with the library. Switch it off instead of deleting it.');
      throw e;
    });
    await this.log(req, `${kind}.delete`, id);
    return r;
  }
  @RequirePermissions('library.manage')
  @Post('languages/:id')
  @HttpCode(200)
  addLanguage(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryLangSave)) b: z.infer<typeof LibraryLangSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('langs', id, b, true, p, req);
  }
  @RequirePermissions('library.manage')
  @Put('languages/:id')
  editLanguage(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryLangSave)) b: z.infer<typeof LibraryLangSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('langs', id, b, false, p, req);
  }
  @RequirePermissions('library.manage')
  @Delete('languages/:id')
  dropLanguage(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.dropShelf('langs', id, p, req);
  }
  @RequirePermissions('library.manage')
  @Post('genres/:id')
  @HttpCode(200)
  addGenre(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryGenreSave)) b: z.infer<typeof LibraryGenreSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('genres', id, b, true, p, req);
  }
  @RequirePermissions('library.manage')
  @Put('genres/:id')
  editGenre(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryGenreSave)) b: z.infer<typeof LibraryGenreSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('genres', id, b, false, p, req);
  }
  @RequirePermissions('library.manage')
  @Delete('genres/:id')
  dropGenre(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.dropShelf('genres', id, p, req);
  }
  @RequirePermissions('library.manage')
  @Post('ages/:id')
  @HttpCode(200)
  addAge(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryAgeSave)) b: z.infer<typeof LibraryAgeSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('ages', id, b, true, p, req);
  }
  @RequirePermissions('library.manage')
  @Put('ages/:id')
  editAge(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryAgeSave)) b: z.infer<typeof LibraryAgeSave>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    return this.saveShelf('ages', id, b, false, p, req);
  }
  @RequirePermissions('library.manage')
  @Delete('ages/:id')
  dropAge(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    return this.dropShelf('ages', id, p, req);
  }

  // ─── collections and the template ─────────────────────────────────────────

  @RequirePermissions('library.manage')
  @Post('collections/:id')
  @HttpCode(200)
  async addCollection(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryCollection)) b: LibraryCollection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.collections(p.id, (now) => {
      if (now.some((c) => c.id === id)) throw new ConflictException(`“${id}” is there already`);
      if (now.length >= LIBRARY_COLLECTIONS_MOST)
        throw new ConflictException(`At most ${LIBRARY_COLLECTIONS_MOST} collections`);
      return [...now, { ...b, id }];
    });
    await this.log(req, 'collection.add', id, { after: b });
    return r;
  }
  @RequirePermissions('library.manage')
  @Put('collections/:id')
  async editCollection(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryCollection)) b: LibraryCollection,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.collections(p.id, (now) => {
      if (!now.some((c) => c.id === id)) throw new NotFoundException('This one is not there any more');
      return now.map((c) => (c.id === id ? { ...b, id } : c));
    });
    await this.log(req, 'collection.edit', id, { after: b });
    return r;
  }
  @RequirePermissions('library.manage')
  @Delete('collections/:id')
  async dropCollection(@Param('id', Id) id: string, @CurrentPrincipal() p: Principal, @Req() req: Request) {
    const r = await this.lib.collections(p.id, (now) => now.filter((c) => c.id !== id));
    await this.log(req, 'collection.delete', id);
    return r;
  }
  @RequirePermissions('library.manage')
  @Put('collection-order')
  async orderCollections(
    @Body(new ZodPipe(OrderBody)) b: z.infer<typeof OrderBody>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const place = (id: string) => (b.ids.includes(id) ? b.ids.indexOf(id) : 1000);
    const r = await this.lib.collections(p.id, (now) => [...now].sort((x, y) => place(x.id) - place(y.id)));
    await this.log(req, 'collection.order');
    return r;
  }
  @RequirePermissions('library.manage')
  @Put('template')
  async template(
    @Body(new ZodPipe(LibraryTemplate)) b: LibraryTemplate,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.template(p.id, b);
    await this.log(req, 'template.edit', undefined, { after: b });
    return r;
  }

  // ─── reports and history ──────────────────────────────────────────────────

  @RequirePermissions('library.read')
  @Get('reports')
  reports(
    @Query(new ZodPipe(ReportsQuery)) q: z.infer<typeof ReportsQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.lib.reports(p.id, q.open === 'yes');
  }
  @RequirePermissions('library.manage')
  @Patch('reports/:id')
  async answer(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(LibraryReportAnswer)) b: z.infer<typeof LibraryReportAnswer>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const r = await this.lib.answer(p.id, id, b);
    await this.log(req, b.open ? 'report.reopen' : 'report.settle', id, { reason: b.note || undefined });
    return r;
  }
  @RequirePermissions('library.read')
  @Get('history')
  history(
    @Query(new ZodPipe(HistoryQuery)) q: z.infer<typeof HistoryQuery>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.lib.history(p.id, q);
  }
}

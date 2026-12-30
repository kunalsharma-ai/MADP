import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type LibraryAid,
  type LibraryBookInput,
  type LibraryBookPage,
  type LibraryBooksQuery,
  type LibraryBulkResult,
  type LibraryCollection,
  type LibraryDesk,
  type LibraryFileRead,
  type LibraryList,
  type LibraryLog,
  type LibraryMoveBody,
  type LibraryMoved,
  type LibraryPart,
  type LibraryPictureAdd,
  type LibraryPictureEdit,
  type LibraryReport,
  type LibraryRow,
  type LibraryShelfKind,
  type LibraryTemplate,
} from '@madp/contracts';
import { Connect, idOf } from './connect.service.js';

const id = encodeURIComponent;

/**
 * Digital Library Management: SampConnect keeps the books and checks every value (its docs/learning-hub.md → Digital
 * library); this passes on what MADP's admins ask for, with their id for the history there.
 */
@Injectable()
export class Library {
  constructor(private readonly connect: Connect) {}

  private async call<T>(by: string, method: string, path = '', body?: unknown): Promise<T> {
    return (await this.connect.client()).admin<T>(by, method, `library${path}`, body);
  }
  private async named<T extends { by: string }>(rows: T[]): Promise<T[]> {
    const names = await this.connect.adminNames(rows.map((r) => r.by));
    return rows.map((r) => ({ ...r, by: names.get(idOf(r.by)) ?? r.by }));
  }
  private async page(p: Promise<LibraryBookPage>): Promise<LibraryBookPage> {
    const b = await p;
    const [log, [me]] = [await this.named(b.log), await this.named<LibraryRow>([b])];
    return { ...b, by: me!.by, log };
  }

  desk = (by: string) => this.call<LibraryDesk>(by, 'GET');
  async list(by: string, q: LibraryBooksQuery): Promise<LibraryList> {
    const s = new URLSearchParams(
      Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])),
    );
    const r = await this.call<LibraryList>(by, 'GET', `/books?${s}`);
    return { ...r, items: await this.named(r.items) };
  }
  book = (by: string, b: string) => this.page(this.call(by, 'GET', `/books/${id(b)}`));
  part = (by: string, b: string, n: number) =>
    this.call<LibraryPart>(by, 'GET', `/books/${id(b)}/parts/${n}`);
  aid = (by: string, b: string, n: number, body: LibraryAid) =>
    this.page(this.call(by, 'PUT', `/books/${id(b)}/parts/${n}/aid`, body));
  keepPicture = (by: string, b: string, bytes: Uint8Array) =>
    this.call<{ pic: string; w: number; h: number }>(by, 'POST', `/books/${id(b)}/art`, bytes);
  addPicture = (by: string, b: string, n: number, body: LibraryPictureAdd) =>
    this.call<LibraryPart>(by, 'POST', `/books/${id(b)}/parts/${n}/art`, body);
  editPicture = (by: string, b: string, n: number, pic: string, body: LibraryPictureEdit) =>
    this.call<LibraryPart>(by, 'PATCH', `/books/${id(b)}/parts/${n}/art/${id(pic)}`, body);
  dropPicture = (by: string, b: string, n: number, pic: string) =>
    this.call<LibraryPart>(by, 'DELETE', `/books/${id(b)}/parts/${n}/art/${id(pic)}`);
  cards = (by: string, b: string, on: boolean) =>
    this.page(this.call(by, 'PUT', `/books/${id(b)}/cards`, { on }));
  add = (by: string, body: { book: LibraryBookInput; again: boolean }) =>
    this.page(this.call(by, 'POST', '/books', body));
  edit = (by: string, b: string, body: LibraryBookInput) =>
    this.page(this.call(by, 'PATCH', `/books/${id(b)}`, body));
  bulk = (by: string, body: { books: unknown[]; dry: boolean }) =>
    this.call<LibraryBulkResult>(by, 'POST', '/bulk', body);
  move = (by: string, body: LibraryMoveBody) => this.call<LibraryMoved>(by, 'POST', '/move', body);

  piece = (by: string, b: string, n: number, set: string, bytes: Uint8Array) =>
    this.call<{ n: number; size: number }>(by, 'POST', `/books/${id(b)}/pieces/${n}?set=${id(set)}`, bytes);
  file = (by: string, b: string, format: string, set: string, of: number) =>
    this.call<LibraryFileRead>(
      by,
      'POST',
      `/books/${id(b)}/file?format=${format}&set=${id(set)}&of=${of}`,
      new Uint8Array(),
    );
  picturePage = (by: string, b: string, n: number, set: string, bytes: Uint8Array) =>
    this.call<{ id: string }>(by, 'POST', `/books/${id(b)}/pages/${n}?set=${id(set)}`, bytes);
  pagesDone = (by: string, b: string, body: unknown) =>
    this.page(this.call(by, 'POST', `/books/${id(b)}/pages`, body));
  cover = (by: string, b: string, bytes: Uint8Array | null) =>
    this.page(
      bytes
        ? this.call(by, 'POST', `/books/${id(b)}/cover`, bytes)
        : this.call(by, 'DELETE', `/books/${id(b)}/cover`),
    );
  async picture(p: string) {
    const r = await (await this.connect.client()).picture(p);
    if (!r || !/^image\/(png|jpeg|webp|gif)$/.test(r.type)) throw new NotFoundException('No such picture');
    return r;
  }

  saveShelf = (by: string, kind: LibraryShelfKind, key: string, body: unknown) =>
    this.call<LibraryDesk>(by, 'PUT', `/shelves/${kind}/${id(key)}`, body);
  dropShelf = (by: string, kind: LibraryShelfKind, key: string) =>
    this.call<LibraryDesk>(by, 'DELETE', `/shelves/${kind}/${id(key)}`);
  /** The list is saved as one; `change` gets the one that is there now, so nothing somebody else added is lost. */
  async collections(by: string, change: (now: LibraryCollection[]) => LibraryCollection[]) {
    const now = (await this.desk(by)).collections;
    return this.call<LibraryDesk>(by, 'PUT', '/collections', { collections: change(now) });
  }
  template = (by: string, body: LibraryTemplate) => this.call<LibraryDesk>(by, 'PUT', '/template', body);

  reports = (by: string, open: boolean) =>
    this.call<LibraryReport[]>(by, 'GET', `/reports?open=${open ? 'yes' : 'no'}`);
  answer = (by: string, r: string, body: unknown) =>
    this.call<object>(by, 'PATCH', `/reports/${id(r)}`, body);
  async history(by: string, q: { q?: string; page: number }): Promise<LibraryLog> {
    const s = new URLSearchParams({ page: String(q.page), ...(q.q ? { q: q.q } : {}) });
    const r = await this.call<LibraryLog>(by, 'GET', `/log?${s}`);
    return { ...r, items: await this.named(r.items) };
  }
}

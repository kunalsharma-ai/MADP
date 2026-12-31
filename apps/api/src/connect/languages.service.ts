import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  LuAudioAdd,
  LuDesk,
  LuDone,
  LuEntriesQuery,
  LuEntry,
  LuEntryPage,
  LuEntrySave,
  LuExportBody,
  LuHistoryRow,
  LuImportBody,
  LuImported,
  LuLanguage,
  LuLanguageSave,
  LuPack,
  LuPolicy,
  LuReport,
  LuReportAnswer,
} from '@madp/contracts';
import { Connect, idOf } from './connect.service.js';

const id = encodeURIComponent;
const query = (q: object) =>
  String(
    new URLSearchParams(
      Object.entries(q).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]])),
    ),
  );
type Signed = { by: string; checkedBy?: string | null; publishedBy?: string | null };

/**
 * Language Universe: SampConnect keeps the courses and every rule about them (its docs/language-universe.md); this
 * passes on what MADP's admins ask for, with their id, and puts their names back.
 */
@Injectable()
export class Languages {
  constructor(private readonly connect: Connect) {}

  private async call<T>(by: string, method: string, path = '', body?: unknown): Promise<T> {
    return (await this.connect.client()).admin<T>(by, method, `languages${path}`, body);
  }
  private async named<T extends Signed>(rows: T[]): Promise<T[]> {
    const names = await this.connect.adminNames(rows.flatMap((r) => [r.by, r.checkedBy ?? null, r.publishedBy ?? null])); // prettier-ignore
    const name = (x: string) => names.get(idOf(x)) ?? x;
    return rows.map((r) => ({
      ...r,
      by: name(r.by),
      ...(r.checkedBy ? { checkedBy: name(r.checkedBy) } : {}),
      ...(r.publishedBy ? { publishedBy: name(r.publishedBy) } : {}),
    }));
  }
  private async page(p: Promise<LuEntry>): Promise<LuEntry> {
    const e = await p;
    const [[head], audio] = await Promise.all([this.named([e]), this.named(e.audio)]);
    return { ...head!, audio };
  }

  desk = (by: string) => this.call<LuDesk>(by, 'GET');
  policy = (by: string, body: LuPolicy) => this.call<LuPolicy>(by, 'PUT', '/policy', body);
  language = (by: string, body: LuLanguageSave) => this.call<LuLanguage>(by, 'PUT', '/language', body);
  prepared = (by: string, lang: string) => this.call<LuImported>(by, 'POST', `/prepared/${id(lang)}`, {});

  beta = (by: string, lang: string, on: boolean) =>
    this.call<{ ok: true }>(by, 'POST', '/beta', { lang, on });
  whole = (by: string, lang: string, to: 'review' | 'approved' | 'published') =>
    this.call<LuDone>(by, 'POST', '/course', { lang, to });

  async list(by: string, q: LuEntriesQuery): Promise<LuEntryPage> {
    const r = await this.call<LuEntryPage>(by, 'GET', `/entries?${query(q)}`);
    return { ...r, items: await this.named(r.items) };
  }
  one = (by: string, e: string) => this.page(this.call(by, 'GET', `/entries/${id(e)}`));
  save = (by: string, body: LuEntrySave, version?: number) =>
    this.page(this.call(by, 'PUT', `/entries${version ? `?version=${version}` : ''}`, body));
  remove = (by: string, e: string) => this.call<{ ok: true }>(by, 'DELETE', `/entries/${id(e)}`);

  move = (by: string, ids: string[], to: 'draft' | 'review' | 'approved', note = '') =>
    this.call<LuDone>(by, 'POST', '/move', { ids, to, note });
  publish = (by: string, ids: string[]) => this.call<LuDone>(by, 'POST', '/publish', { ids });
  takeOff = (by: string, ids: string[]) => this.call<LuDone>(by, 'POST', '/take-off', { ids });

  import = (by: string, body: LuImportBody) => this.call<LuImported>(by, 'POST', '/import', body);
  export = (by: string, q: LuExportBody) => this.call<LuPack>(by, 'GET', `/export?${query(q)}`);

  addAudio = (by: string, a: LuAudioAdd, bytes: Uint8Array) =>
    this.page(this.call(by, 'POST', `/audio?${query(a)}`, bytes));
  checkAudio = (by: string, a: string, ok: boolean) =>
    this.page(this.call(by, 'PATCH', `/audio/${id(a)}`, { ok }));
  dropAudio = (by: string, a: string) => this.page(this.call(by, 'DELETE', `/audio/${id(a)}`));
  async audio(by: string, a: string): Promise<{ type: string; bytes: Buffer }> {
    const r = await (await this.connect.client()).file(by, `languages/audio/${id(a)}`);
    const type = r?.headers.get('content-type') ?? '';
    if (!r || !/^audio\/(mpeg|ogg|wav|mp4|webm)$/.test(type)) {
      await r?.body?.cancel();
      throw new NotFoundException('This recording is not there any more');
    }
    return { type, bytes: Buffer.from(await r.arrayBuffer()) };
  }

  reports = (by: string, all: boolean) =>
    this.call<LuReport[]>(by, 'GET', `/reports${all ? '?open=all' : ''}`);
  answer = (by: string, r: string, body: LuReportAnswer) =>
    this.call<{ ok: true }>(by, 'PATCH', `/reports/${id(r)}`, body);
  history = async (by: string, lang?: string) =>
    this.named(await this.call<LuHistoryRow[]>(by, 'GET', `/history${lang ? `?lang=${id(lang)}` : ''}`));
}

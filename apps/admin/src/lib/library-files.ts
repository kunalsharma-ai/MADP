import { unzipSync } from 'fflate';
import { LIBRARY_FILE_BYTES, LIBRARY_PAGES_MOST, LIBRARY_PIECE_BYTES } from '@madp/contracts';
import type { Result } from './result';
import { fileDoneAction, pagesDoneAction } from '@/app/library-actions';

/**
 * Book files, read in the admin's browser. EPUB and HTML go to the library as they are, in pieces; a PDF or a comic
 * becomes one picture per page. Every request stays under 1 MB, so no server in between has to be set up for it.
 */
export const BOOK_ACCEPT = '.epub,.html,.htm,.xhtml,.pdf,.cbz,.zip,image/jpeg,image/png,image/webp';
export const COVER_ACCEPT = 'image/jpeg,image/png,image/webp';
export type BookKind = 'epub' | 'html' | 'pdf' | 'zip' | 'pictures';
const isPicture = (name: string) => /\.(jpe?g|png|webp)$/i.test(name);
export const isCoverFile = (f: File) => isPicture(f.name) || /^image\/(jpeg|png|webp)$/.test(f.type);

/** What a file is, by its first bytes as well as its name. */
export async function kindOf(f: File): Promise<BookKind | null> {
  const head = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
  const text = new TextDecoder('latin1').decode(head);
  if (text.startsWith('%PDF-') || text.slice(0, 1024).includes('%PDF-')) return 'pdf';
  if (text.startsWith('PK'))
    return /\.epub$/i.test(f.name) || text.includes('application/epub+zip') ? 'epub' : 'zip';
  if (isCoverFile(f)) return 'pictures';
  if (/\.(x?html?)$/i.test(f.name) || /<(!doctype html|html)/i.test(text)) return 'html';
  return null;
}
/** "10.jpg" comes after "9.jpg". */
const inOrder = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

const PAGE_SIDE = 1500;
function canvasOf(w: number, h: number, most: number) {
  const k = Math.min(1, most / Math.min(w, h), 4000 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  return c;
}
async function jpeg(c: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.86, 0.78, 0.68, 0.55, 0.4]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (!b) break;
    if (b.size <= LIBRARY_PIECE_BYTES) return b;
  }
  throw new Error('A page could not be made small enough');
}
/** A picture as it is when it is small already; else smaller, on a white ground. */
export async function pictureFor(b: Blob): Promise<Blob> {
  let img: ImageBitmap;
  try {
    img = await createImageBitmap(b);
  } catch {
    throw new Error('One of the pictures can’t be opened. Use JPG, PNG or WebP.');
  }
  try {
    if (b.size <= LIBRARY_PIECE_BYTES && Math.max(img.width, img.height) <= 4000) return b;
    const c = canvasOf(img.width, img.height, PAGE_SIDE);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return await jpeg(c);
  } finally {
    img.close();
  }
}

export type Say = (done: number, of: number) => void;
/**
 * One request with bytes, tried again after a short break in the connection. A book of many pages can be faster than
 * MADP lets one admin be; then it waits instead of giving up.
 */
async function send(path: string, body: Blob): Promise<unknown> {
  let why = 'The upload was interrupted';
  let wait = 0;
  for (let tries = 0, busy = 0; tries < 3 && busy < 8;) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    wait = 0;
    try {
      const r = await fetch(`/library/send/${path}`, {
        method: 'POST',
        body,
        headers: { 'x-madp-upload': '1' },
      });
      if (r.ok) return await r.json().catch(() => null);
      why =
        ((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? `Error ${r.status}`;
      if (r.status === 429) {
        busy++;
        wait = 12_000;
        continue;
      }
      if (r.status < 500) break;
    } catch {
      why = 'No connection. Check the internet and try again.';
    }
    tries++;
    wait = 1500 * tries;
  }
  throw new Error(why);
}
const newSet = () => crypto.randomUUID();
async function sendPieces(book: string, set: string, b: Blob, say?: Say): Promise<number> {
  const n = Math.ceil(b.size / LIBRARY_PIECE_BYTES);
  for (let i = 0; i < n; i++) {
    await send(
      `${book}/pieces/${i}?set=${set}`,
      b.slice(i * LIBRARY_PIECE_BYTES, (i + 1) * LIBRARY_PIECE_BYTES),
    );
    say?.(i + 1, n);
  }
  return n;
}
const value = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

/** A picture for the text of a book; its id comes back. */
export const sendPicture = async (book: string, f: Blob) =>
  (await send(`${book}/art`, await pictureFor(f))) as { pic: string; w: number; h: number };
export const sendCover = async (book: string, f: Blob) => send(`${book}/cover`, await pictureFor(f));

interface Pages {
  count: number;
  /** One page after the other, so a long book does not fill the memory. */
  page: (n: number) => Promise<{ picture: Blob; text: string }>;
  close: () => void;
}
function picturesOf(list: { name: string; blob: () => Blob }[]): Pages {
  const l = [...list].sort((a, b) => inOrder(a.name, b.name));
  return {
    count: l.length,
    page: async (n) => ({ picture: await pictureFor(l[n]!.blob()), text: '' }),
    close: () => undefined,
  };
}
function comicOf(bytes: Uint8Array): Pages {
  let files: Record<string, Uint8Array>;
  let size = 0;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!isPicture(f.name) || /(^|\/)(__MACOSX|\.)/.test(f.name)) return false;
        size += f.originalSize;
        if (size > 1_500_000_000) throw new Error('too large');
        return true;
      },
    });
  } catch {
    throw new Error(
      'This comic file can’t be opened. It must be a CBZ or ZIP with JPG, PNG or WebP pictures.',
    );
  }
  const names = Object.keys(files);
  if (!names.length) throw new Error('There are no JPG, PNG or WebP pictures in this file.');
  return picturesOf(
    names.map((name) => ({ name, blob: () => new Blob([files[name] as Uint8Array<ArrayBuffer>]) })),
  );
}
async function pdfOf(bytes: Uint8Array): Promise<Pages> {
  const pdf = await import('pdfjs-dist');
  const port = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), {
    type: 'module',
  });
  const worker = pdf.PDFWorker.create({ port });
  const at = (d: string) => new URL(`/pdfjs/${d}/`, location.href).href;
  const task = pdf.getDocument({
    data: bytes,
    worker,
    cMapUrl: at('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: at('standard_fonts'),
    wasmUrl: at('wasm'),
    iccUrl: at('iccs'),
    enableXfa: false,
  });
  const close = () => {
    void task.destroy();
    worker.destroy();
    port.terminate();
  };
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    close();
    throw new Error(
      (e as Error).name === 'PasswordException'
        ? 'This PDF is locked with a password. Upload one without it.'
        : 'This PDF can’t be opened. It may be damaged.',
      { cause: e },
    );
  }
  return {
    count: doc.numPages,
    close,
    page: async (n) => {
      const p = await doc.getPage(n + 1);
      const one = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({ scale: Math.min(4, PAGE_SIDE / Math.min(one.width, one.height)) });
      const canvas = canvasOf(viewport.width, viewport.height, 99_999);
      await p.render({ canvas, viewport, background: '#fff' }).promise;
      const words = await p.getTextContent();
      const text = words.items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('');
      p.cleanup();
      return { picture: await jpeg(canvas), text: text.replaceAll('\u0000', '').slice(0, 20_000) };
    },
  };
}

/**
 * Puts a file into a book that is there already. The old file stays until the new one has arrived whole; readers keep
 * their place, bookmarks and notes. `about`: what the file says about itself.
 */
export async function sendBook(book: string, files: File[], say: Say) {
  const first = files[0];
  if (!first) throw new Error('Choose a file');
  const kind = await kindOf(first);
  if (!kind) throw new Error('Use an EPUB, HTML or PDF file, a comic (CBZ or ZIP) or pictures.');
  if (
    files.reduce((n, f) => n + f.size, 0) >
    (kind === 'epub' || kind === 'html' ? LIBRARY_FILE_BYTES : 500_000_000)
  )
    throw new Error(
      kind === 'epub' || kind === 'html' ? 'This file is larger than 40 MB.' : 'These files are too large.',
    );
  const set = newSet();
  if (kind === 'epub' || kind === 'html') {
    const of = await sendPieces(book, set, first, say);
    return value(await fileDoneAction(book, kind, set, of));
  }
  const pages =
    kind === 'pictures'
      ? picturesOf(files.filter(isCoverFile).map((f) => ({ name: f.name, blob: () => f })))
      : kind === 'pdf'
        ? await pdfOf(new Uint8Array(await first.arrayBuffer()))
        : comicOf(new Uint8Array(await first.arrayBuffer()));
  try {
    if (pages.count > LIBRARY_PAGES_MOST)
      throw new Error(
        `This has ${pages.count} pages; at most ${LIBRARY_PAGES_MOST} fit in one book. Split it into parts.`,
      );
    const texts: string[] = [];
    for (let n = 0; n < pages.count; n++) {
      const p = await pages.page(n);
      texts.push(p.text);
      await send(`${book}/pages/${n}?set=${set}`, p.picture);
      say(n + 1, pages.count);
    }
    const pieces = texts.some(Boolean)
      ? await sendPieces(book, `${set}-words`, new Blob([JSON.stringify(texts)]))
      : 0;
    return { book: value(await pagesDoneAction(book, set, pages.count, pieces)), about: null };
  } finally {
    pages.close();
  }
}

const plain = (s: string) =>
  s
    .replace(/\.[^.]+$/, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/** Do a book's file and a cover belong together? "Panch-Parmeshwar.epub" and "panch parmeshwar cover.jpg" do. */
export const sameName = (a: string, b: string) =>
  plain(a).replace(/cover$/, '') === plain(b).replace(/cover$/, '');
/** "panch_parmeshwar-01.epub" as a title to start with. */
export const titleFrom = (file: string) =>
  file
    .replace(/\.[^.]+$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

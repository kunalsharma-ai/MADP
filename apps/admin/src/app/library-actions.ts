'use server';

import { revalidatePath } from 'next/cache';
import {
  stepOf,
  type LibraryAid,
  type LibraryBookInput,
  type LibraryBookPage,
  type LibraryBulkResult,
  type LibraryCollection,
  type LibraryFileRead,
  type LibraryList,
  type LibraryMoveBody,
  type LibraryMoved,
  type LibraryPart,
  type LibraryPictureAdd,
  type LibraryPictureEdit,
  type LibraryTemplate,
} from '@madp/contracts';
import { api, ApiError } from '@/lib/api';
import type { Result } from '@/lib/result';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** One call to the library through MADP's API, which checks the right and the values. */
async function call<T>(method: Method, path: string, json?: unknown, change = true): Promise<Result<T>> {
  try {
    const data = await api<T>(`/library${path}`, { method, ...(json === undefined ? {} : { json }) });
    if (change) revalidatePath('/library', 'layout');
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.message };
    throw e;
  }
}
const seg = encodeURIComponent;

export const addBookAction = async (book: LibraryBookInput, again = false) =>
  call<LibraryBookPage>('POST', '/books', { book, again });
export const editBookAction = async (id: string, book: LibraryBookInput) =>
  call<LibraryBookPage>('PATCH', `/books/${seg(id)}`, book);
export const moveBooksAction = async (body: LibraryMoveBody) =>
  call<LibraryMoved>('POST', `/${stepOf(body.to)}`, body);
export const bulkBooksAction = async (books: Record<string, unknown>[], dry: boolean) =>
  call<LibraryBulkResult>('POST', '/bulk', { books, dry }, !dry);
export const fileDoneAction = async (id: string, format: 'epub' | 'html', set: string, of: number) =>
  call<LibraryFileRead>('POST', `/books/${seg(id)}/file?format=${format}&set=${set}&of=${of}`);
export const pagesDoneAction = async (id: string, set: string, count: number, pieces: number) =>
  call<LibraryBookPage>('POST', `/books/${seg(id)}/pages`, { set, count, pieces });
export const removeCoverAction = async (id: string) =>
  call<LibraryBookPage>('DELETE', `/books/${seg(id)}/cover`);
export const findBooksAction = async (q: string) =>
  call<LibraryList>('GET', `/books?size=10&sort=changed&q=${seg(q)}`, undefined, false);
export const readPartAction = async (id: string, n: number) =>
  call<LibraryPart>('GET', `/books/${seg(id)}/parts/${n}`, undefined, false);
export const saveAidAction = async (id: string, n: number, aid: LibraryAid) =>
  call<LibraryBookPage>('PUT', `/books/${seg(id)}/parts/${n}/aid`, aid);
export const addPictureAction = async (id: string, n: number, body: LibraryPictureAdd) =>
  call<LibraryPart>('POST', `/books/${seg(id)}/parts/${n}/art`, body);
export const editPictureAction = async (id: string, n: number, pic: string, body: LibraryPictureEdit) =>
  call<LibraryPart>('PATCH', `/books/${seg(id)}/parts/${n}/art/${seg(pic)}`, body);
export const removePictureAction = async (id: string, n: number, pic: string) =>
  call<LibraryPart>('DELETE', `/books/${seg(id)}/parts/${n}/art/${seg(pic)}`);
export const cardsAction = async (id: string, on: boolean) =>
  call<LibraryBookPage>('PUT', `/books/${seg(id)}/cards`, { on });

export type Shelf = 'languages' | 'genres' | 'ages' | 'collections';
export const saveShelfAction = async (kind: Shelf, id: string, body: object, isNew: boolean) =>
  call<object>(isNew ? 'POST' : 'PUT', `/${kind}/${seg(id)}`, body);
export const deleteShelfAction = async (kind: Shelf, id: string) =>
  call<object>('DELETE', `/${kind}/${seg(id)}`);
export const orderCollectionsAction = async (ids: string[]) =>
  call<{ collections: LibraryCollection[] }>('PUT', '/collection-order', { ids });
export const saveTemplateAction = async (t: LibraryTemplate) => call<object>('PUT', '/template', t);
export const answerReportAction = async (id: string, open: boolean, note: string) =>
  call<object>('PATCH', `/reports/${seg(id)}`, { open, note });

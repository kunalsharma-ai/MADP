import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const SESSION_COOKIE = 'madp_session';
/** Brand picked in the brand switcher. The API checks it against the admin's grants on every request. */
export const BRAND_COOKIE = 'madp_brand';

/**
 * The brand this request works in: the switcher's choice when the admin may use it, otherwise every brand side by
 * side for those allowed, otherwise the first brand granted. Read once per request (React cache).
 */
export const currentBrand = cache(async (): Promise<string | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const res = await fetch(`${API}/auth/me`, {
    cache: 'no-store',
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const me = (await res.json()) as { brands: string[]; permissions: string[] };
  const allowAll = me.permissions.includes('dashboard.read');
  const picked = jar.get(BRAND_COOKIE)?.value;
  if (
    picked &&
    (picked === 'all' || /^[a-z][a-z0-9_]{1,15}$/.test(picked)) &&
    (picked === 'all' ? allowAll : me.brands.includes(picked))
  )
    return picked;
  return allowAll ? 'all' : (me.brands[0] ?? null);
});
const API = process.env.MADP_API_URL ?? 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The API's own short name of the problem, when it gives one. */
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

/**
 * How long a screen waits for the API. The API answers by itself within 50 s ("still working"); this is the backstop
 * that still beats the front proxy's 60 s, so the admin sees MADP's message, never the proxy's bare 504 page.
 */
const API_WAIT_MS = Number(process.env.MADP_API_WAIT_MS) || 56_000;

/** Server-side call to the MADP API with the admin's session token (kept in an httpOnly cookie). */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const brand = await currentBrand();
  // Rights are chosen section by section, so "who am I" is asked for the screen the admin is on.
  const screen = path === '/auth/me' ? (await headers()).get('x-madp-screen') : null;
  const signal = init.signal ?? AbortSignal.timeout(API_WAIT_MS);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      signal,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(brand ? { 'x-madp-brand': brand } : {}),
        ...(screen ? { 'x-madp-screen': screen } : {}),
        ...init.headers,
      },
      ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
    });
  } catch (e) {
    if (signal.aborted)
      throw new ApiError(504, 'MADP took too long to answer (the panel is slow). Try again in a minute.');
    throw e;
  }
  if (res.status === 401) redirect('/login');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const b = body as { message?: string; problems?: string[]; code?: string };
    const msg = b.message ?? res.statusText;
    throw new ApiError(
      res.status,
      b.problems?.length ? `${msg}: ${b.problems.join('; ')}` : msg,
      b.code ?? null,
    );
  }
  return body as T;
}

export async function apiPublic<T>(
  path: string,
  json: unknown,
): Promise<{ ok: boolean; status: number; body: T }> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(json),
  });
  return { ok: res.ok, status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

/** Sends the bytes of one part of a file on to the API, with the same session. No brand: SampConnect is one for all. */
export async function apiPiece(path: string, bytes: ArrayBuffer): Promise<Response> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return fetch(`${API}${path}`, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(API_WAIT_MS),
    body: bytes,
    headers: {
      accept: 'application/json',
      'content-type': 'application/octet-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

/** Raw server-side GET (CSV downloads), with the same session and brand headers. */
/** A raw API response (files). With `json`, a POST with that body. */
export async function apiRaw(
  path: string,
  json?: unknown,
  opts: { brand?: string; timeoutMs?: number; headers?: Record<string, string> } = {},
): Promise<Response> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // A file a page links to names its brand, so switching brands in another tab can't swap it (the API still checks
  // the admin's grants for that brand).
  const brand = opts.brand ?? (await currentBrand());
  return fetch(`${API}${path}`, {
    cache: 'no-store',
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
    ...(json === undefined ? {} : { method: 'POST', body: JSON.stringify(json) }),
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(brand ? { 'x-madp-brand': brand } : {}),
      ...(json === undefined ? {} : { 'content-type': 'application/json' }),
      ...opts.headers,
    },
  });
}

/** Sends the bytes of one request on to the API, with the same session (a page of a book, a piece of a file). No brand: the library is shared by all. */
export async function apiSend(
  path: string,
  bytes: ArrayBuffer,
  opts: { brand?: boolean } = {},
): Promise<Response> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const brand = opts.brand ? await currentBrand() : null;
  return fetch(`${API}${path}`, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(API_WAIT_MS),
    body: bytes,
    headers: {
      accept: 'application/json',
      'content-type': 'application/octet-stream',
      ...(brand ? { 'x-madp-brand': brand } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

const TIMEOUT_MS = 20_000;
/** A batch of people makes accounts one by one: on a busy server that takes longer than a look does. */
const PEOPLE_TIMEOUT_MS = 90_000;

/** The admin API of the SampConnect installation (its docs/panel-network.md), called with MADP's own key. */
export class ConnectClient {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  /** MADP's own calls. `by` is the admin's id, for the log on the other side. */
  admin<T>(by: string, method: string, path: string, body?: unknown, longer = 0): Promise<T> {
    const slow = /^(people|basics|library\/bulk|library\/books\/[^/]+\/file(\?.*)?)$/.test(path);
    const wait = Math.max(this.timeoutMs, longer, slow ? PEOPLE_TIMEOUT_MS : 0);
    return this.send<T>(`/admin/${path}`, method, { 'x-madp-actor': by }, body, wait);
  }

  /** Where SampConnect runs, for the addresses an admin hands on. */
  get address(): string {
    return this.baseUrl;
  }

  /** A one-use address that opens SampConnect for one member; `key` is the panel's, not MADP's. */
  launch(key: string, externalUserId: string): Promise<{ url: string; expiresAt: string }> {
    return this.send(
      '/launch',
      'POST',
      { authorization: `Bearer ${key}` },
      { externalUserId, deviceName: 'MADP' },
    );
  }

  /** The photo or video of a reported status. `path` is the signed link SampConnect gave a moment ago. */
  reviewFile = (path: string) => this.get(`/api${path}`);
  /** A cover or a page of a book in the library. Everybody who reads may see it, so it needs no key. */
  picture = (id: string) => this.get(`/api/v1/learning/books/pictures/${encodeURIComponent(id)}`);
  /** A picture of Rewards & Benefits; members see it too, so it needs no key. */
  benefitPicture = (id: string) => this.get(`/api/v1/benefits/pictures/${encodeURIComponent(id)}`);
  private async get(path: string): Promise<{ type: string; bytes: Buffer } | null> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      return res.ok
        ? { type: res.headers.get('content-type') ?? '', bytes: Buffer.from(await res.arrayBuffer()) }
        : null;
    } catch {
      return null;
    }
  }

  /** A file of the admin side, passed on while it comes in; a video is asked for in parts. */
  async file(by: string, path: string, range?: string): Promise<Response | null> {
    const res = await fetch(`${this.baseUrl}/api/v1/panel-network/admin/${path}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(10 * 60_000),
      headers: {
        authorization: `Bearer ${this.key}`,
        'x-madp-actor': by,
        ...(range ? { range } : {}),
      },
    }).catch(() => null);
    if (res && (res.ok || res.status === 416)) return res;
    await res?.body?.cancel();
    return null;
  }

  /** A file a member sent to the support team. */
  async supportFile(
    by: string,
    chatId: string,
    fileId: string,
  ): Promise<{ type: string; name: string; bytes: Buffer } | null> {
    try {
      const res = await fetch(
        `${this.baseUrl}/api/v1/panel-network/admin/support/${encodeURIComponent(chatId)}/files/${fileId}`,
        {
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
          headers: { authorization: `Bearer ${this.key}`, 'x-madp-actor': by },
        },
      );
      if (!res.ok) return null;
      const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1];
      return {
        type: res.headers.get('content-type') ?? 'application/octet-stream',
        name: name ? decodeURIComponent(name) : 'file',
        bytes: Buffer.from(await res.arrayBuffer()),
      };
    } catch {
      return null;
    }
  }

  private async send<T>(
    path: string,
    method: string,
    headers: Record<string, string>,
    body?: unknown,
    timeoutMs = this.timeoutMs,
  ): Promise<T> {
    const raw = body instanceof Uint8Array;
    let status: number;
    let text: string;
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/panel-network${path}`, {
        method,
        // the key must never follow a redirect to another host
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          authorization: `Bearer ${this.key}`,
          accept: 'application/json',
          ...(body === undefined
            ? {}
            : { 'content-type': raw ? 'application/octet-stream' : 'application/json' }),
          ...headers,
        },
        ...(body === undefined
          ? {}
          : { body: raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
      });
      status = res.status;
      text = await res.text();
    } catch (e) {
      if (e instanceof Error && e.name === 'TimeoutError')
        throw new GatewayTimeoutException({
          code: 'connect_timeout',
          message: 'SampConnect took too long to answer',
        });
      throw new BadGatewayException({
        code: 'connect_unreachable',
        message: 'SampConnect does not answer at its address',
      });
    }
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = undefined;
    }
    if (status >= 200 && status < 300 && json !== undefined) return json as T;
    const error = (json as { error?: { message?: unknown } } | null | undefined)?.error;
    const message = typeof error?.message === 'string' ? error.message.slice(0, 300) : null;
    if (status === 401)
      throw new BadGatewayException({
        code: 'connect_key',
        message: 'SampConnect refused the key. Save the right one in SampConnect → Settings.',
      });
    // without an error body it is not SampConnect that says "not found", but whatever runs at that address
    if (status === 404 && !message)
      throw new BadGatewayException({
        code: 'connect_address',
        message: 'There is no SampConnect for the panels at this address',
      });
    if (status === 404 && message?.startsWith('Cannot '))
      throw new ConflictException({
        code: 'connect_old',
        message:
          'SampConnect runs an older build that does not know this yet. Deploy its newest build first.',
      });
    const payload = { code: 'connect_refused', message: message ?? `SampConnect answered ${status}` };
    if (status === 404) throw new NotFoundException(payload);
    if (status === 403 || status === 409) throw new ConflictException(payload);
    if (status === 400 || status === 413 || status === 415 || status === 422)
      throw new UnprocessableEntityException(payload);
    throw new BadGatewayException(payload);
  }
}

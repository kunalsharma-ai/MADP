import { lookup as dnsLookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { pageText, type ProbeResult } from './business-rules.js';

/** One DNS look-up may take this long. */
const DNS_TIMEOUT_MS = 3_000;
/** The whole HTTPS visit (all redirects) may take this long. */
const HTTPS_TIMEOUT_MS = 6_000;
/** Read at most this much of the home page. */
const MAX_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;

/** Private, loopback, link-local, carrier-grade NAT, multicast and other non-public ranges: never visited. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return isPublicAddress(mapped[1]!);
  const v = isIP(ip);
  if (!v) return false;
  return !PRIVATE.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timed out'), { code: 'ETIMEOUT' })), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function resolve(host: string): Promise<{ address: string; family: number }[]> {
  return withTimeout(dnsLookup(host, { all: true, verbatim: true }), DNS_TIMEOUT_MS);
}

/**
 * The look-up used for the HTTPS visit: only public addresses, so a member's answer can never make MADP call an
 * internal service (SSRF). The address is checked on every connection, redirects included.
 */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname).then(
    (all) => {
      const pub = all.filter((a) => isPublicAddress(a.address));
      if (!pub.length) {
        callback(Object.assign(new Error('private address'), { code: 'EPRIVATE' }), '', 4);
        return;
      }
      if ((options as { all?: boolean }).all)
        (callback as unknown as (e: null, a: typeof pub) => void)(null, pub);
      else callback(null, pub[0]!.address, pub[0]!.family);
    },
    (e: NodeJS.ErrnoException) => callback(e, '', 4),
  );
};

function plainError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'ETIMEOUT' || code === 'ETIMEDOUT') return 'it took too long to answer';
  if (code === 'ECONNREFUSED') return 'the server refused the connection';
  if (code === 'ECONNRESET') return 'the server closed the connection';
  if (code === 'EPRIVATE') return 'it points to a private address';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'the domain could not be found';
  if (code.startsWith('ERR_TLS') || code.includes('CERT') || code === 'EPROTO')
    return 'its security certificate is not valid';
  return 'it could not be reached';
}

function get(url: URL, deadline: number): Promise<{ status: number; location: string | null; body: string }> {
  return new Promise((resolveGet, reject) => {
    const left = deadline - Date.now();
    if (left <= 0) return reject(Object.assign(new Error('timed out'), { code: 'ETIMEOUT' }));
    const req = request(
      url,
      {
        method: 'GET',
        lookup: safeLookup,
        timeout: left,
        headers: {
          'user-agent': 'MADP-business-check/1.0 (website check)',
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'accept-language': 'en',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolveGet({ status, location, body: '' });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size <= MAX_BYTES) chunks.push(c);
          else res.destroy();
        });
        const done = () => resolveGet({ status, location, body: Buffer.concat(chunks).toString('utf8') });
        res.on('end', done);
        res.on('close', done);
        res.on('error', done);
      },
    );
    const timer = setTimeout(
      () => req.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEOUT' })),
      left,
    );
    req.on('timeout', () => req.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEOUT' })));
    req.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.on('close', () => clearTimeout(timer));
    req.end();
  });
}

/** DNS, then the HTTPS home page (up to 3 redirects, https only, public addresses only). Never throws. */
export async function probeWebsite(url: URL): Promise<ProbeResult> {
  let dns: ProbeResult['dns'];
  try {
    const all = await resolve(url.hostname);
    dns = all.some((a) => isPublicAddress(a.address)) ? 'ok' : 'private';
  } catch (e) {
    const code = (e as { code?: string }).code;
    dns = code === 'ENOTFOUND' || code === 'ENODATA' ? 'no_domain' : 'error';
  }
  if (dns !== 'ok') return { dns, https: null };
  const deadline = Date.now() + HTTPS_TIMEOUT_MS;
  let current = new URL(url.toString());
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const r = await get(current, deadline);
      if (r.status >= 300 && r.status < 400 && r.location) {
        const next = new URL(r.location, current);
        if (next.protocol !== 'https:')
          return { dns, https: { error: 'it sends visitors to a page without HTTPS' } };
        if (next.port && next.port !== '443')
          return { dns, https: { error: 'it sends visitors to an unusual port' } };
        current = next;
        continue;
      }
      const page = pageText(r.body);
      return {
        dns,
        https: {
          status: r.status,
          finalHost: current.hostname.toLowerCase(),
          title: page.title,
          text: page.text,
        },
      };
    }
    return { dns, https: { error: 'it redirects too many times' } };
  } catch (e) {
    return { dns, https: { error: plainError(e) } };
  }
}

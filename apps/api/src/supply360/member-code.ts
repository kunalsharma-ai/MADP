import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

/**
 * The short code Supply360 shows for a member in place of the long reference, e.g. `T2O-3FA9-C21B`: the panel and
 * the first 8 hex digits of SHA-256 of this client's reference. Shown on the Supply360 project page so a person in
 * Supply360 can be matched to the member here, with no name or e-mail leaving MADP. Must stay the same as
 * `memberCode` in Supply360 (apps/api/src/common/member-code.ts); both test the vector ref_testvector → T2O-097B-62AD.
 */
export function memberCode(panel: string, ref: string): string {
  const h = createHash('sha256').update(ref, 'utf8').digest('hex').slice(0, 8).toUpperCase();
  return `${panel.toUpperCase()}-${h.slice(0, 4)}-${h.slice(4)}`;
}

/** A typed code (with or without panel and dashes) or a reference; null when it is neither. */
export function parseMemberSearch(
  raw: string,
): { ref: string } | { panel: string | null; hex: string } | null {
  const s = raw.trim();
  if (/^ref_[A-Za-z0-9_-]{4,64}$/.test(s)) return { ref: s };
  const joined = s
    .toUpperCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .join('');
  const hex = joined.slice(-8);
  const rest = joined.slice(0, -8);
  if (!/^[0-9A-F]{8}$/.test(hex)) return null;
  if (rest && !/^[A-Z][A-Z0-9_]{1,15}$/.test(rest)) return null;
  return { panel: rest ? rest.toLowerCase() : null, hex };
}

/** The same match in SQL over a reference column and a panel column. */
export function memberSearchSql(ref: SQL, panel: SQL, raw: string): SQL | null {
  const q = parseMemberSearch(raw);
  if (!q) return null;
  if ('ref' in q) return sql`${ref} = ${q.ref}`;
  const hex = sql`upper(substr(encode(sha256(convert_to(${ref}, 'UTF8')), 'hex'), 1, 8)) = ${q.hex}`;
  return q.panel ? sql`(${hex} and ${panel} = ${q.panel})` : hex;
}

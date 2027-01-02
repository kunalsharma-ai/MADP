import {
  AGE_BANDS,
  AUDIENCE_GENDERS,
  DEVICE_KINDS,
  DEVICE_SYSTEMS,
  HealthAccessPurpose,
  type AgeBand,
  type AudienceGender,
  type CountsRequest,
  type DeviceKind,
  type DeviceOs,
} from '@madp/contracts';

/** Shared by the page (reading the address) and the explorer (writing it back), so a link opens the same search. */

type SP = Record<string, string | string[] | undefined>;
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : ([] as string[]).concat(v));

export function readFilters(sp: SP, panelCodes: string[], segmentKeys: string[]): CountsRequest {
  const attrKey = typeof sp.attr === 'string' ? sp.attr.slice(0, 100) : '';
  const values = (typeof sp.values === 'string' ? sp.values : '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 50);
  const purpose = (HealthAccessPurpose.options as readonly string[]).includes(String(sp.purpose ?? ''))
    ? (sp.purpose as HealthAccessPurpose)
    : undefined;
  return clean({
    panels: arr(sp.panel).filter((p) => panelCodes.includes(p)) as CountsRequest['panels'],
    categories: arr(sp.category).filter((c) => segmentKeys.includes(c)) as CountsRequest['categories'],
    countries: [
      ...new Set(
        arr(sp.country)
          .flatMap((c) => c.split(','))
          .map((c) => c.trim().toLowerCase())
          .filter((c) => /^[a-z]{2}$/.test(c)),
      ),
    ],
    ageBands: arr(sp.age).filter((a): a is AgeBand => (AGE_BANDS as readonly string[]).includes(a)),
    genders: arr(sp.gender).filter((g): g is AudienceGender =>
      (AUDIENCE_GENDERS as readonly string[]).includes(g),
    ),
    devices: arr(sp.device).filter((d): d is DeviceKind => (DEVICE_KINDS as readonly string[]).includes(d)),
    operatingSystems: arr(sp.os).filter((o): o is DeviceOs =>
      (DEVICE_SYSTEMS as readonly string[]).includes(o),
    ),
    verifiedEmailOnly: sp.verified === '1',
    students: sp.students === '1',
    attributes: attrKey && values.length ? [{ key: attrKey, values }] : [],
    purpose,
  });
}

/** Drops empty parts so saved searches and links stay short. */
export function clean(f: CountsRequest): CountsRequest {
  const out: CountsRequest = {};
  if (f.panels?.length) out.panels = f.panels;
  if (f.categories?.length) out.categories = f.categories;
  if (f.countries?.length) out.countries = f.countries;
  if (f.ageBands?.length) out.ageBands = f.ageBands;
  if (f.genders?.length) out.genders = f.genders;
  if (f.devices?.length) out.devices = f.devices;
  if (f.operatingSystems?.length) out.operatingSystems = f.operatingSystems;
  if (f.verifiedEmailOnly) out.verifiedEmailOnly = true;
  if (f.students) out.students = true;
  if (f.attributes?.length) out.attributes = f.attributes;
  if (f.purpose && f.attributes?.length) out.purpose = f.purpose;
  return out;
}

export function toQuery(f: CountsRequest): string {
  const q = new URLSearchParams();
  for (const p of f.panels ?? []) q.append('panel', p);
  for (const c of f.categories ?? []) q.append('category', c);
  for (const c of f.countries ?? []) q.append('country', c);
  for (const a of f.ageBands ?? []) q.append('age', a);
  for (const g of f.genders ?? []) q.append('gender', g);
  for (const d of f.devices ?? []) q.append('device', d);
  for (const o of f.operatingSystems ?? []) q.append('os', o);
  if (f.verifiedEmailOnly) q.set('verified', '1');
  if (f.students) q.set('students', '1');
  const a = f.attributes?.[0];
  if (a) {
    q.set('attr', a.key);
    q.set('values', a.values.join(','));
  }
  if (f.purpose && a) q.set('purpose', f.purpose);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export const isEmpty = (f: CountsRequest) => Object.keys(clean(f)).length === 0;

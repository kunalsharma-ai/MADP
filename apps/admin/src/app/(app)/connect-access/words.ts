import type { ConnectAccess, ConnectAccessRule } from '@madp/contracts';

export interface Names {
  panels: Record<string, string>;
  segments: Record<string, string>;
  /** Written on the server: a browser may spell a country another way, and then the page would not match. */
  countries: Record<string, string>;
}

/** A few names, then how many more. */
export function some(list: string[], max = 4): string {
  if (list.length <= max) return list.join(', ');
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
}
/** One rule as a sentence: who, and where. */
export function ruleWords(r: ConnectAccessRule, n: Names): string {
  const who = r.segments.length ? some(r.segments.map((x) => n.segments[x] ?? x)) : 'everybody';
  const on = r.panels.length ? ` on ${some(r.panels.map((x) => n.panels[x] ?? x))}` : '';
  const from = r.countries.length ? ` in ${some(r.countries.map((x) => n.countries[x] ?? x))}` : '';
  return `${who}${on}${from}`;
}

/** What changed between two settings, in words. */
export function changes(a: ConnectAccess, b: ConnectAccess, n: Names): string[] {
  const out: string[] = [];
  const diff = (name: string, was: string[], now: string[], word: (x: string) => string) => {
    const off = now.filter((x) => !was.includes(x));
    const on = was.filter((x) => !now.includes(x));
    if (off.length) out.push(`${name} switched off: ${some(off.map(word), 8)}`);
    if (on.length) out.push(`${name} switched on: ${some(on.map(word), 8)}`);
  };
  diff('Countries', a.countriesOff, b.countriesOff, (x) => n.countries[x] ?? x);
  diff('Panels', a.panelsOff, b.panelsOff, (x) => n.panels[x] ?? x);
  diff('Member types', a.segmentsOff, b.segmentsOff, (x) => n.segments[x] ?? x);
  diff('Teens', b.teensOn ?? [], a.teensOn ?? [], (x) => n.segments[x] ?? x);
  if (a.noCountry !== b.noCountry)
    out.push(`Members without a country: ${b.noCountry ? 'switched on' : 'switched off'}`);
  const text = (r: ConnectAccessRule) => `${r.allow ? 'On' : 'Off'} for ${ruleWords(r, n)}`;
  const same = (x: ConnectAccessRule, y: ConnectAccessRule) => JSON.stringify(x) === JSON.stringify(y);
  for (const r of b.rules) if (!a.rules.some((x) => same(x, r))) out.push(`Rule added: ${text(r)}`);
  for (const r of a.rules) if (!b.rules.some((x) => same(x, r))) out.push(`Rule removed: ${text(r)}`);
  return out;
}

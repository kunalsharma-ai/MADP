import { BANK_ISSUES, type BankIssue, type BankOverview, type BankQuestion } from '@madp/contracts';

type Row = Record<string, unknown>;
const CHOICE = new Set(['radio', 'checkbox', 'select', 'multiselect', 'grid', 'dropdown']);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map(str).filter(Boolean);

/** The folder a question sits in: its subject when set, otherwise its key without the trailing number or dash. */
export function groupOf(name: string, topic: string | null): string {
  if (topic) return topic.toLowerCase();
  const base = name
    .toLowerCase()
    .replace(/[-_.]?\d+$/, '')
    .replace(/[-_.]+$/, '');
  return base || 'other';
}

/**
 * Builds the question bank overview from the panel's own export (Profile / Question / Option). Pure, so it is
 * tested without a panel. Holds no member data: only questions, option counts and profile names.
 */
export function bankOverview(bank: { Profile?: Row[]; Question?: Row[]; Option?: Row[] }): BankOverview {
  const qs = (bank.Question ?? []).filter((q) => q && typeof q === 'object');
  const labels = new Map(qs.map((q) => [str(q.name).toLowerCase(), str(q.label)]));
  const options = new Map<string, number>();
  for (const o of bank.Option ?? []) {
    if (o.isActive === false) continue;
    const k = str(o.question).toLowerCase();
    options.set(k, (options.get(k) ?? 0) + 1);
  }
  const profiles = new Map<string, string[]>();
  for (const p of bank.Profile ?? []) {
    const tag = `${str(p.slug) || str(p.name)} (${str(p.category)})`;
    const pages = Array.isArray(p.pages) ? p.pages : [];
    for (const page of pages)
      for (const n of Array.isArray(page) ? page : [page]) {
        const k = str(n).toLowerCase();
        if (!k) continue;
        const was = profiles.get(k) ?? [];
        if (!was.includes(tag)) profiles.set(k, [...was, tag]);
      }
  }
  const byType: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  const byIssue = Object.fromEntries(BANK_ISSUES.map((i) => [i, 0])) as Record<BankIssue, number>;
  const languages: Record<string, number> = {};
  const questions: BankQuestion[] = qs.map((q) => {
    const name = str(q.name).toLowerCase();
    const type = str(q.type).toLowerCase() || 'text';
    const parent = str(q.parent).toLowerCase() || null;
    const topic = str(q.topic) || null;
    const tr =
      q.translations && typeof q.translations === 'object' ? (q.translations as Record<string, unknown>) : {};
    const langs = Object.entries(tr)
      .filter(([, v]) => v && typeof v === 'object' && str((v as Row).label))
      .map(([k]) => k)
      .sort();
    const issues: BankIssue[] = [];
    if (!name) issues.push('no_key');
    if (!str(q.label)) issues.push('no_wording');
    if (CHOICE.has(type) && !options.get(name)) issues.push('no_options');
    if (parent && !labels.has(parent)) issues.push('missing_parent');
    if (name && !profiles.has(name)) issues.push('not_in_profile');
    const category = list(q.category).map((c) => c.toLowerCase());
    byType[type] = (byType[type] ?? 0) + 1;
    for (const c of category) byCategory[c] = (byCategory[c] ?? 0) + 1;
    for (const i of issues) byIssue[i]++;
    for (const l of langs) languages[l] = (languages[l] ?? 0) + 1;
    return {
      name,
      label: str(q.label),
      type,
      category,
      parent,
      parentLabel: parent ? (labels.get(parent) ?? null) : null,
      group: groupOf(name, topic),
      topic,
      required: q.isRequired !== false,
      active: q.isActive !== false,
      options: options.get(name) ?? 0,
      langs,
      profiles: profiles.get(name) ?? [],
      issues,
    };
  });
  return { questions, counts: { questions: questions.length, byType, byCategory, byIssue, languages } };
}

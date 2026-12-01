import type { NetworkStatus } from '@madp/contracts';

export type Network = NetworkStatus;
export const DAY = 86_400_000;

export const daysSince = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY) : null);

/** Overdue after the approved schedule's days, else after 7 days with no data. */
export function overdue(n: Network) {
  const limit = n.schedule?.status === 'approved' ? n.schedule.everyDays : 7;
  const d = daysSince(n.lastReceivedAt);
  return { limit, days: d, late: d === null ? n.liveApproved : d > limit };
}

/** The steps a new network goes through, each done or not, in order. */
export function checklist(n: Network) {
  return [
    { key: 'added', label: 'Network added', done: true, href: '/panels' },
    { key: 'live', label: 'Live sync approved', done: n.liveApproved, href: '/panel-connections' },
    { key: 'questions', label: 'Questions sent', done: n.inbox.questions > 0 },
    { key: 'members', label: 'Members sent', done: n.inbox.members > 0 },
    { key: 'answers', label: 'Answers sent', done: n.inbox.answers > 0 },
    { key: 'synced', label: 'Members synced into MADP', done: n.members > 0, href: '/connectors' },
    { key: 'mapped', label: 'Questions mapped', done: n.inbox.questions > 0 && n.pendingMappings === 0, href: '/mappings' },
  ];
}

export type Light = 'green' | 'amber' | 'red' | 'grey';
export function lightOf(n: Network): Light {
  if (!n.liveApproved) return 'grey';
  if (overdue(n).late) return 'red';
  return checklist(n).every((s) => s.done) ? 'green' : 'amber';
}
export const LIGHT: Record<Light, { word: string; from: string; to: string }> = {
  green: { word: 'All good', from: '#34d399', to: '#059669' },
  amber: { word: 'Setting up', from: '#fbbf24', to: '#f97316' },
  red: { word: 'No new data', from: '#fb7185', to: '#e11d48' },
  grey: { word: 'Waiting for approval', from: '#cbd5e1', to: '#94a3b8' },
};

/** A small CSV reader for the browser preview (quotes, commas and new lines inside quotes). */
export function parseCsvText(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out.filter((r) => r.some((x) => x.trim() !== ''));
}

export const toCsv = (rows: string[][]) =>
  rows.map((r) => r.map((v) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(',')).join('\n') + '\n';

export function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}

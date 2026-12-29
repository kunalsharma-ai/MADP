'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  CONNECT_REGIONS,
  type ConnectAccess,
  type ConnectAccessCounts,
  type ConnectRegion,
} from '@madp/contracts';
import { Flag } from '@/components/country';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, fmt, input, pill } from '@/components/ui';
import type { Names } from './words';

const SHOW = [
  ['all', 'All'],
  ['on', 'On'],
  ['off', 'Off'],
  ['people', 'With members'],
] as const;

const nameOf = (n: Names, code: string) => n.countries[code] ?? code;

/** Every country with a tick: ticked is on. Whole regions, or all of them, in one click. */
export function Countries({
  a,
  counts,
  other,
  names,
  ro,
  set,
}: {
  a: ConnectAccess;
  counts: ConnectAccessCounts;
  other: string[];
  names: Names;
  ro: boolean;
  set: (v: Partial<ConnectAccess>) => void;
}) {
  const [words, setWords] = useState('');
  const [show, setShow] = useState<(typeof SHOW)[number][0]>('all');
  const [region, setRegion] = useState<ConnectRegion | ''>('');
  const regions = useMemo(
    () =>
      (Object.entries(CONNECT_REGIONS) as [ConnectRegion, string[]][]).map(([name, codes]) => ({
        name,
        codes: [...codes, ...(name === 'Other' ? other : [])].sort((x, y) =>
          nameOf(names, x).localeCompare(nameOf(names, y)),
        ),
      })),
    [other, names],
  );
  const all = regions.flatMap((r) => r.codes);
  const off = new Set(a.countriesOff);
  const turn = (codes: string[], on: boolean) =>
    set({
      countriesOff: (on
        ? a.countriesOff.filter((x) => !codes.includes(x))
        : [...new Set([...a.countriesOff, ...codes])]
      ).sort(),
    });
  const q = words.trim().toLowerCase();
  const fits = (c: string) =>
    (!q || nameOf(names, c).toLowerCase().includes(q) || c.toLowerCase() === q) &&
    (show === 'all' ||
      (show === 'people' ? Boolean(counts.countries[c]?.people) : (show === 'off') === off.has(c)));
  const shown = regions
    .filter((r) => !region || r.name === region)
    .map((r) => ({ ...r, list: r.codes.filter(fits) }))
    .filter((r) => r.list.length);
  const listed = shown.flatMap((r) => r.list);
  return (
    <Card>
      <CardHeader
        title="Countries"
        hint="A tick means SampConnect is on. The country comes from the member’s profile on the panel."
        action={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">{fmt(all.length - off.size)} on</Badge>
            <Badge tone={off.size ? 'danger' : 'neutral'}>{fmt(off.size)} off</Badge>
          </span>
        }
      />
      <div className="grid gap-3 border-b border-border px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <input
              type="search"
              className={`${input} pl-9`}
              placeholder="Find a country"
              aria-label="Find a country"
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </span>
          {SHOW.map(([k, name]) => (
            <button
              key={k}
              type="button"
              className={pill(show === k)}
              aria-pressed={show === k}
              onClick={() => setShow(k)}
            >
              {name}
            </button>
          ))}
          {ro ? null : (
            <span className="flex gap-1 sm:ml-auto">
              <button type="button" className={btn.secondary} onClick={() => turn(listed, true)}>
                {listed.length === all.length ? 'All on' : `These ${fmt(listed.length)} on`}
              </button>
              <button type="button" className={btn.secondary} onClick={() => turn(listed, false)}>
                {listed.length === all.length ? 'All off' : `These ${fmt(listed.length)} off`}
              </button>
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Region">
          <button
            type="button"
            className={pill(!region)}
            aria-pressed={!region}
            onClick={() => setRegion('')}
          >
            Every region
          </button>
          {regions.map((r) => {
            const on = r.codes.filter((c) => !off.has(c)).length;
            return (
              <button
                key={r.name}
                type="button"
                className={pill(region === r.name)}
                aria-pressed={region === r.name}
                onClick={() => setRegion(region === r.name ? '' : r.name)}
              >
                {r.name}
                <span className="num opacity-70">
                  {on}/{r.codes.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {shown.length ? (
        shown.map((r) => {
          const on = r.list.filter((c) => !off.has(c)).length;
          return (
            <fieldset key={r.name} className="border-b border-border px-5 py-4 last:border-0" disabled={ro}>
              <legend className="sr-only">{r.name}</legend>
              <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-[13.5px] font-semibold">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={on === r.list.length}
                  ref={(el) => {
                    if (el) el.indeterminate = on > 0 && on < r.list.length;
                  }}
                  onChange={() => turn(r.list, on !== r.list.length)}
                />
                {r.name}
                <span className="num text-xs font-normal text-fg-3">
                  {fmt(on)} of {fmt(r.list.length)} on
                </span>
              </label>
              <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {r.list.map((c) => {
                  const people = counts.countries[c]?.people ?? 0;
                  return (
                    <li key={c}>
                      <label
                        className={`flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] ${ro ? '' : 'cursor-pointer hover:bg-surface-2'} ${off.has(c) ? 'text-fg-3' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-accent"
                          checked={!off.has(c)}
                          onChange={() => turn([c], off.has(c))}
                        />
                        <Flag code={c} />
                        <span className="min-w-0 flex-1 truncate" title={nameOf(names, c)}>
                          {nameOf(names, c)}
                        </span>
                        {people ? <span className="num text-xs text-fg-3">{fmt(people)}</span> : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })
      ) : (
        <p className="px-5 py-8 text-center text-sm text-fg-3">
          No country fits. Change the search or the filter.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4">
        <Toggle
          on={a.noCountry}
          readOnly={ro}
          label="Members without a country on their profile"
          onClick={() => set({ noCountry: !a.noCountry })}
        />
        <p className="min-w-56 flex-1 text-[13px]">
          <span className="font-medium">Members without a country on their profile</span>
          <span className="block text-xs text-fg-3">
            {fmt(counts.countries['']?.people ?? 0)} people. When you close a country, think about these too.
          </span>
        </p>
        <ToggleLabel on={a.noCountry} />
      </div>
      <p className="border-t border-border px-5 py-3 text-xs text-fg-3">
        Hong Kong, Macao and Taiwan are countries of their own in this list. “China” does not include them.
      </p>
    </Card>
  );
}

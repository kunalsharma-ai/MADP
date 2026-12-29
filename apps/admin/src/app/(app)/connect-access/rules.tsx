'use client';

import { useState } from 'react';
import {
  CONNECT_COUNTRIES,
  CONNECT_REGIONS,
  accessRulesInOrder,
  type ConnectAccessRule,
} from '@madp/contracts';
import { X } from 'lucide-react';
import { Flag } from '@/components/country';
import { Badge, Card, CardHeader, btn, input } from '@/components/ui';
import { Chip, flip } from '../connect/parts';
import { ruleWords, type Names } from './words';

const blank = (): ConnectAccessRule => ({
  id: crypto.randomUUID(),
  allow: false,
  countries: [],
  panels: [],
  segments: [],
});

/** Country and panel and member type together: "off for HCP in Germany", "on for Consumer in the USA". */
export function Rules({
  rules,
  names,
  other,
  ro,
  set,
}: {
  rules: ConnectAccessRule[];
  names: Names;
  other: string[];
  ro: boolean;
  set: (rules: ConnectAccessRule[]) => void;
}) {
  const countryName = (c: string) => names.countries[c] ?? c;
  const [d, setD] = useState<ConnectAccessRule | null>(null);
  const put = (v: Partial<ConnectAccessRule>) => setD((x) => (x ? { ...x, ...v } : x));
  const codes = [...CONNECT_COUNTRIES, ...other].sort((x, y) => countryName(x).localeCompare(countryName(y)));
  return (
    <Card>
      <CardHeader
        title="Combined rules"
        hint="A rule opens SampConnect for teens only when it names Teens. For a mix of country, panel and member type. The most exact rule decides, before the single switches. Of two equally exact rules, “off” wins."
        action={
          ro || d ? null : (
            <button type="button" className={btn.secondary} onClick={() => setD(blank())}>
              Add a rule
            </button>
          )
        }
      />
      {d ? (
        <div className="grid gap-4 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
            SampConnect is
            <Chip on={d.allow} onClick={() => put({ allow: true })}>
              On
            </Chip>
            <Chip on={!d.allow} onClick={() => put({ allow: false })}>
              Off
            </Chip>
            for
          </div>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">
              Member types <span className="font-normal text-fg-3">(none picked: all)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(names.segments).map(([k, name]) => (
                <Chip
                  key={k}
                  on={d.segments.includes(k)}
                  onClick={() => put({ segments: flip(d.segments, k).sort() })}
                >
                  {name}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">
              Panels <span className="font-normal text-fg-3">(none picked: all)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(names.panels).map(([k, name]) => (
                <Chip
                  key={k}
                  on={d.panels.includes(k)}
                  onClick={() => put({ panels: flip(d.panels, k).sort() })}
                >
                  {name}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">
              Countries <span className="font-normal text-fg-3">(none picked: all)</span>
            </legend>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${input} max-w-64`}
                aria-label="Add a country or a region"
                value=""
                onChange={(e) => {
                  const v = e.target.value;
                  const add = v in CONNECT_REGIONS ? CONNECT_REGIONS[v as keyof typeof CONNECT_REGIONS] : [v];
                  put({ countries: [...new Set([...d.countries, ...add])].sort() });
                }}
              >
                <option value="">Add a country or a region…</option>
                <optgroup label="Whole regions">
                  {Object.keys(CONNECT_REGIONS)
                    .filter((r) => r !== 'Other')
                    .map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                </optgroup>
                <optgroup label="Countries">
                  {codes
                    .filter((c) => !d.countries.includes(c))
                    .map((c) => (
                      <option key={c} value={c}>
                        {countryName(c)}
                      </option>
                    ))}
                </optgroup>
              </select>
              {d.countries.length > 1 ? (
                <button type="button" className={btn.ghost} onClick={() => put({ countries: [] })}>
                  Remove all
                </button>
              ) : null}
            </div>
            {d.countries.length ? (
              <ul className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {d.countries.map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[12.5px] hover:border-danger"
                      aria-label={`Remove ${countryName(c)}`}
                      onClick={() => put({ countries: d.countries.filter((x) => x !== c) })}
                    >
                      <Flag code={c} /> {countryName(c)} <X className="size-3" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn.primary}
              disabled={!(d.countries.length + d.panels.length + d.segments.length)}
              onClick={() => {
                set(
                  rules.some((r) => r.id === d.id)
                    ? rules.map((r) => (r.id === d.id ? d : r))
                    : [...rules, d],
                );
                setD(null);
              }}
            >
              Use this rule
            </button>
            <button type="button" className={btn.ghost} onClick={() => setD(null)}>
              Cancel
            </button>
            <p className="text-[13px] text-fg-2">
              {d.allow ? 'On' : 'Off'} for: {ruleWords(d, names)}
            </p>
          </div>
        </div>
      ) : null}
      {rules.length ? (
        <ol className="divide-y divide-border">
          {accessRulesInOrder(rules).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13.5px]">
              <Badge tone={r.allow ? 'teal' : 'danger'}>{r.allow ? 'On' : 'Off'}</Badge>
              <span className="min-w-56 flex-1">{ruleWords(r, names)}</span>
              {ro ? null : (
                <span className="flex gap-1">
                  <button type="button" className={btn.ghost} disabled={Boolean(d)} onClick={() => setD(r)}>
                    Change
                  </button>
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={Boolean(d)}
                    onClick={() => set(rules.filter((x) => x.id !== r.id))}
                  >
                    Remove
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : d ? null : (
        <p className="px-5 py-8 text-center text-sm text-fg-3">
          No combined rule. The switches for countries, panels and member types decide.
        </p>
      )}
    </Card>
  );
}

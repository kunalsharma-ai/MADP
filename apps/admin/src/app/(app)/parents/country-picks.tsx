'use client';

import { X } from 'lucide-react';
import { Flag } from '@/components/country';
import { input } from '@/components/ui';

export interface CountryOption {
  code: string;
  name: string;
  n?: number;
}

/** Picked countries as chips, and a list to add one more. Nothing picked means every country. */
export function CountryPicks({
  value,
  options,
  onChange,
  label,
}: {
  value: string[];
  /** Named and sorted on the server, as a browser may spell a country another way. */
  options: CountryOption[];
  onChange: (v: string[]) => void;
  label: string;
}) {
  const left = options.filter((o) => !value.includes(o.code));
  const nameOf = (c: string) => options.find((o) => o.code === c)?.name ?? c.toUpperCase();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((c) => (
        <button
          key={c}
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft/50 px-2.5 py-1 text-[12.5px] font-medium text-fg hover:bg-accent-soft"
          aria-label={`Remove ${nameOf(c)}`}
          onClick={() => onChange(value.filter((x) => x !== c))}
        >
          {c === 'none' ? null : <Flag code={c} />}
          {nameOf(c)}
          <X className="size-3.5 text-fg-3" aria-hidden />
        </button>
      ))}
      <select
        className={`${input} !w-auto max-w-full py-1 text-[12.5px]`}
        value=""
        aria-label={label}
        onChange={(e) => e.target.value && onChange([...value, e.target.value])}
      >
        <option value="">{value.length ? 'Add a country' : 'All countries'}</option>
        {left.map((o) => (
          <option key={o.code} value={o.code}>
            {o.name}
            {o.n === undefined ? '' : ` (${o.n})`}
          </option>
        ))}
      </select>
    </div>
  );
}

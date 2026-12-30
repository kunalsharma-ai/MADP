'use client';

import { useState, useSyncExternalStore } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { CONNECT_COUNTRIES, type BenefitOrderState, type BenefitRewardState } from '@madp/contracts';
import { Badge, btn, input } from '@/components/ui';
import { Flag, countryName } from '@/components/country';
import { Toggle } from '@/components/toggle';
import { cn } from '@/lib/cn';
import { COVER_ACCEPT, pictureFor } from '@/lib/library-files';

export { Choose, Drop, Field, useDo, type Can } from '../library/lib';

export const STATE_LABEL: Record<BenefitRewardState, string> = {
  live: 'Open',
  out: 'Out of stock',
  scheduled: 'Scheduled',
  ended: 'Ended',
  off: 'Off',
  archived: 'Archived',
};
const TONE = {
  live: 'teal',
  out: 'danger',
  scheduled: 'accent',
  ended: 'neutral',
  off: 'neutral',
  archived: 'neutral',
} as const;
export const RewardState = ({ state }: { state: BenefitRewardState }) => (
  <Badge tone={TONE[state]}>{STATE_LABEL[state]}</Badge>
);
const ORDER_TONE = {
  pending: 'neutral',
  waiting: 'warn',
  ready: 'teal',
  used: 'accent',
  expired: 'neutral',
  failed: 'danger',
} as const;
export const OrderState = ({ state, label }: { state: BenefitOrderState; label: string }) => (
  <Badge tone={ORDER_TONE[state]}>{label}</Badge>
);

/** ISO time to what a date-and-time box shows, in the admin's own time zone, and back. */
export const toBox = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromBox = (v: string) => (v ? new Date(v).toISOString() : null);

/** A number box that keeps what is typed; empty is `none`. */
export function Num({
  value,
  onChange,
  none = 0,
  ...rest
}: { value: number | null; onChange: (n: number | null) => void; none?: number | null } & Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange'
>) {
  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={rest.min ?? 0}
      className={input}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? none : Number(e.target.value))}
    />
  );
}

/** A switch with its words, for forms. */
export function Switch({
  on,
  onChange,
  label,
  hint,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 text-[13px]">
      <Toggle on={on} label={label} disabled={disabled} onClick={() => onChange(!on)} />
      <span>
        <span className="block font-medium text-fg">{label}</span>
        {hint ? <span className="text-[12px] text-fg-3">{hint}</span> : null}
      </span>
    </div>
  );
}

const NAMES = [...CONNECT_COUNTRIES]
  .map((c) => [c, countryName(c)] as const)
  .sort((a, b) => a[1].localeCompare(b[1]));
const never = () => () => {};
/** Every country by name. Filled in by the browser: its names differ here and there from the server's. */
export function CountryOptions({ without = [] }: { without?: string[] }) {
  const here = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  if (!here) return null;
  return NAMES.filter(([c]) => !without.includes(c)).map(([c, n]) => (
    <option key={c} value={c}>
      {n}
    </option>
  ));
}
/** The countries something is for. Empty means `none`. */
export function CountryPick({
  value,
  onChange,
  none,
  label,
  disabled,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  none: string;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        {value.length ? null : <span className="text-[12.5px] text-fg-3">{none}</span>}
        {value.map((c) => (
          <span
            key={c}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[12.5px]"
          >
            <Flag code={c} /> {countryName(c)}
            <button
              type="button"
              disabled={disabled}
              aria-label={`Remove ${countryName(c)}`}
              className="text-fg-3 hover:text-danger"
              onClick={() => onChange(value.filter((x) => x !== c))}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <select
        className={input}
        aria-label={label}
        disabled={disabled}
        value=""
        onChange={(e) => e.target.value && onChange([...value, e.target.value])}
      >
        <option value="">Add a country…</option>
        <CountryOptions without={value} />
      </select>
    </div>
  );
}

/** Puts a picture up; the answer is its id. */
async function sendPicture(f: File): Promise<string> {
  const r = await fetch('/benefits/picture/send', {
    method: 'POST',
    headers: { 'x-madp-upload': '1', 'content-type': 'application/octet-stream' },
    body: await pictureFor(f),
  });
  const b = (await r.json().catch(() => ({}))) as { pictureId?: string; message?: string };
  if (!r.ok || !b.pictureId) throw new Error(b.message ?? 'The picture could not be sent');
  return b.pictureId;
}
export function PictureField({
  label,
  value,
  onChange,
  hint = 'PNG, JPG or WebP',
}: {
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid content-start gap-1 text-[13px]">
      <span className="font-medium text-fg">
        {label}
        <span className="ml-1.5 text-[11.5px] font-normal text-fg-3">optional</span>
      </span>
      <div className="flex items-center gap-3">
        <label
          className={cn(
            'grid size-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed border-border bg-surface-2 text-fg-3 transition focus-within:border-accent hover:border-accent/50',
            busy && 'animate-pulse',
          )}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/benefits/picture/${value}`} alt="" className="size-full object-contain" />
          ) : (
            <ImagePlus className="size-5" aria-hidden />
          )}
          <input
            type="file"
            className="sr-only"
            aria-label={label}
            accept={COVER_ACCEPT}
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setBusy(true);
              try {
                onChange(await sendPicture(f));
              } catch (x) {
                toast.error(x instanceof Error ? x.message : 'The picture could not be sent');
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        <span className="text-[12px] text-fg-3">
          {busy ? 'Sending…' : hint}
          {value && !busy ? (
            <button type="button" className={cn(btn.ghost, 'block px-0')} onClick={() => onChange(null)}>
              Remove
            </button>
          ) : null}
        </span>
      </div>
    </div>
  );
}

export function Colours({
  value,
  onChange,
}: {
  value: [string, string];
  onChange: (v: [string, string]) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {([0, 1] as const).map((i) => (
        <input
          key={i}
          type="color"
          aria-label={i ? 'Second colour' : 'First colour'}
          className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
          value={value[i]}
          onChange={(e) => onChange(i ? [value[0], e.target.value] : [e.target.value, value[1]])}
        />
      ))}
      <span
        aria-hidden
        className="h-9 flex-1 rounded-lg"
        style={{ background: `linear-gradient(120deg, ${value[0]}, ${value[1]})` }}
      />
    </div>
  );
}

export function FormEnd({
  onClose,
  onSave,
  pending,
  ready = true,
  label = 'Save',
  children,
}: {
  onClose: () => void;
  onSave: () => void;
  pending: boolean;
  ready?: boolean;
  label?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto flex gap-2">{children}</span>
      <button type="button" className={btn.secondary} onClick={onClose}>
        Not now
      </button>
      <button type="button" className={btn.primary} disabled={pending || !ready} onClick={onSave}>
        {label}
      </button>
    </div>
  );
}

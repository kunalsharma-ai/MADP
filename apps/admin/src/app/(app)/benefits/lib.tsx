'use client';

import { useState, useSyncExternalStore } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  BENEFIT_ARTS,
  BENEFIT_ART_COLORS,
  BENEFIT_ART_LABELS,
  CONNECT_COUNTRIES,
  type BenefitArt,
  type BenefitAudience,
  type BenefitDesk,
  type BenefitOrderState,
  type BenefitRewardState,
} from '@madp/contracts';
import { Badge, btn, input } from '@/components/ui';
import { Flag, countryName } from '@/components/country';
import { usePanels } from '@/components/panels-context';
import { Toggle } from '@/components/toggle';
import { cn } from '@/lib/cn';
import { COVER_ACCEPT, pictureFor } from '@/lib/library-files';
import { Art } from './look';

export { Choose, Drop, Field, useDo, type Can } from '../library/lib';

export const STATE_LABEL: Record<BenefitRewardState, string> = {
  live: 'Open',
  out: 'Out of stock',
  scheduled: 'Scheduled',
  ended: 'Expired',
  draft: 'Draft',
  off: 'Paused',
  archived: 'Archived',
};
const TONE = {
  live: 'teal',
  out: 'danger',
  scheduled: 'accent',
  ended: 'neutral',
  draft: 'neutral',
  off: 'warn',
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

/** One of our drawings; choosing one brings its colours. */
export function ArtPick({
  value,
  onChange,
  none,
  only = BENEFIT_ARTS,
}: {
  value: BenefitArt | null;
  onChange: (art: BenefitArt | null, colors: [string, string]) => void;
  /** Words of an empty choice. */
  none?: string;
  only?: readonly BenefitArt[];
}) {
  return (
    <div role="group" aria-label="Drawing" className="flex flex-wrap gap-1.5">
      {none ? (
        <button
          type="button"
          aria-pressed={!value}
          className={cn(
            'h-11 rounded-xl border px-3 text-[12px]',
            value ? 'border-border' : 'border-accent bg-accent-soft',
          )}
          onClick={() => onChange(null, BENEFIT_ART_COLORS.gift)}
        >
          {none}
        </button>
      ) : null}
      {only.map((a) => (
        <button
          key={a}
          type="button"
          title={BENEFIT_ART_LABELS[a]}
          aria-label={BENEFIT_ART_LABELS[a]}
          aria-pressed={value === a}
          className={cn(
            'size-11 rounded-xl border p-1 transition hover:-translate-y-px',
            a === 'again' && 'bg-slate-500',
            value === a ? 'border-accent bg-accent-soft ring-2 ring-accent/40' : 'border-border',
          )}
          onClick={() => onChange(a, BENEFIT_ART_COLORS[a])}
        >
          <Art art={a} />
        </button>
      ))}
    </div>
  );
}

const EMPTY: BenefitAudience = { segments: [], others: false, people: [] };
/** In words, for lists. */
export function audienceWords(a: Partial<BenefitAudience> | undefined, desk: Pick<BenefitDesk, 'segments'>) {
  const { segments, others, people } = { ...EMPTY, ...a };
  if (!segments.length && !others && !people.length) return 'Everybody';
  const name = new Map(desk.segments.map((s) => [s.key, s.label]));
  return [
    ...segments.map((k) => name.get(k) ?? 'A member type that is gone'),
    ...(others ? ['SampConnect users from no panel'] : []),
    ...(people.length ? [`${people.length} chosen members`] : []),
  ].join(', ');
}
/** Who sees an offer. Health groups and teens are never offered here, and the server refuses them too. */
export function AudienceField({
  value,
  onChange,
  desk,
}: {
  value: Partial<BenefitAudience> | undefined;
  onChange: (v: BenefitAudience) => void;
  desk: Pick<BenefitDesk, 'segments'>;
}) {
  const panels = usePanels();
  const v: BenefitAudience = { ...EMPTY, ...value };
  const all = !v.segments.length && !v.others && !v.people.length;
  const [picking, setPicking] = useState(v.people.length > 0);
  const [panel, setPanel] = useState(panels[0]?.code ?? '');
  const [ids, setIds] = useState('');
  const chip = (on: boolean) =>
    cn(
      'min-h-9 rounded-full border px-3.5 text-[13px] font-medium transition',
      on ? 'border-transparent bg-accent text-white' : 'border-border bg-surface hover:border-accent/50',
    );
  const gone = v.segments.filter((k) => !desk.segments.some((s) => s.key === k));
  const add = () => {
    const have = new Set(v.people.map((p) => `${p.panel}:${p.externalUserId}`));
    const more = [...new Set(ids.split(/[\s,;]+/).filter(Boolean))]
      .filter((x) => !have.has(`${panel}:${x}`))
      .map((externalUserId) => ({ panel, externalUserId }));
    onChange({ ...v, people: [...v.people, ...more].slice(0, 2000) });
    setIds('');
  };
  return (
    <div className="grid gap-2.5 text-[13px]">
      <div role="group" aria-label="Who gets it" className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={all && !picking}
          className={chip(all && !picking)}
          onClick={() => {
            setPicking(false);
            onChange(EMPTY);
          }}
        >
          Everybody
        </button>
        {desk.segments.map((s) => {
          const on = v.segments.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              className={chip(on)}
              onClick={() =>
                onChange({
                  ...v,
                  segments: on ? v.segments.filter((k) => k !== s.key) : [...v.segments, s.key],
                })
              }
            >
              {s.label}
            </button>
          );
        })}
        {gone.map((k) => (
          <button
            key={k}
            type="button"
            className={cn(chip(true), 'bg-danger')}
            onClick={() => onChange({ ...v, segments: v.segments.filter((x) => x !== k) })}
          >
            A member type that is gone: remove
          </button>
        ))}
        <button
          type="button"
          aria-pressed={v.others}
          className={chip(v.others)}
          onClick={() => onChange({ ...v, others: !v.others })}
        >
          SampConnect users from no panel
        </button>
        <button
          type="button"
          aria-pressed={picking}
          className={chip(picking)}
          onClick={() => {
            if (picking) onChange({ ...v, people: [] });
            setPicking(!picking);
          }}
        >
          Chosen members
        </button>
      </div>
      {picking ? (
        <div className="grid gap-2 rounded-xl border border-border p-3">
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
            <select
              className={input}
              aria-label="Panel of the members"
              value={panel}
              onChange={(e) => setPanel(e.target.value)}
            >
              {panels.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            <textarea
              className={input}
              rows={1}
              aria-label="Member IDs"
              placeholder="Member IDs, one in each line or with commas"
              value={ids}
              onChange={(e) => setIds(e.target.value)}
            />
            <button type="button" className={btn.secondary} disabled={!ids.trim() || !panel} onClick={add}>
              Add
            </button>
          </div>
          {v.people.length ? (
            <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {v.people.map((p) => (
                <li
                  key={`${p.panel}:${p.externalUserId}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[12px]"
                >
                  {panels.find((x) => x.code === p.panel)?.name ?? p.panel} · {p.externalUserId}
                  <button
                    type="button"
                    aria-label={`Remove ${p.externalUserId}`}
                    className="text-fg-3 hover:text-danger"
                    onClick={() => onChange({ ...v, people: v.people.filter((x) => x !== p) })}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-fg-3">
              Nobody chosen yet. The member ID is on the member’s own page in MADP.
            </p>
          )}
        </div>
      ) : null}
      <p className="text-[12px] text-fg-3">
        Patients and caregivers can’t be chosen as a group: an offer only for them would tell something about
        their health. Teens never see rewards.
      </p>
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

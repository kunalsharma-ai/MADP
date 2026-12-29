'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, CircleAlert, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { LIBRARY_STATES, type LibraryDesk, type LibraryMoved, type LibraryState } from '@madp/contracts';
import { Badge, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { Result } from '@/lib/result';

export interface Can {
  create: boolean;
  edit: boolean;
  delete: boolean;
  manage: boolean;
}
/** What the forms need of the library. */
export type Desk = Pick<LibraryDesk, 'langs' | 'genres' | 'ages' | 'template'>;

/** Runs one change, says how it went and shows the fresh values. */
export function useDo() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(work: () => Promise<Result<T>>, done: string | ((r: T) => void), after?: (r: T) => void) =>
    start(async () => {
      const r = await work();
      if (!r.ok) return void toast.error(r.error);
      if (typeof done === 'string') toast.success(done);
      else done(r.data);
      after?.(r.data);
      router.refresh();
    });
  return { pending, run };
}
/** "3 published", and why the others stayed where they are. */
export function sayMoved(word: string) {
  return (r: LibraryMoved) => {
    if (r.moved.length)
      toast.success(`${r.moved.length} ${r.moved.length === 1 ? 'book' : 'books'}: ${word}`);
    for (const s of r.stayed.slice(0, 4))
      toast.warning(`“${s.title}” stays as it is. Still needed: ${s.why.join(', ')}`, { duration: 12_000 });
    if (r.stayed.length > 4)
      toast.warning(`${r.stayed.length - 4} more books stay as they are. Open them to see why.`);
  };
}

const TONES: Record<LibraryState, 'neutral' | 'accent' | 'teal' | 'warn' | 'danger'> = {
  waiting: 'neutral',
  draft: 'neutral',
  review: 'warn',
  scheduled: 'accent',
  published: 'teal',
  hidden: 'neutral',
  archived: 'neutral',
  removed: 'danger',
  failed: 'danger',
};
export const StateBadge = ({ state }: { state: LibraryState }) => (
  <Badge tone={TONES[state]}>{LIBRARY_STATES[state]}</Badge>
);

/** The cover, or a plain one with the title when the app draws it. */
export function Thumb({ id, title, className }: { id: string | null; title: string; className?: string }) {
  return id ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/library/picture/${id}`}
      alt=""
      loading="lazy"
      className={cn(
        'h-14 w-10 shrink-0 rounded-md border border-border bg-surface-2 object-cover shadow-soft',
        className,
      )}
    />
  ) : (
    <span
      aria-hidden
      title={title}
      className={cn(
        'grid h-14 w-10 shrink-0 place-items-center rounded-md bg-gradient-to-br from-[var(--v1-ink)] to-[var(--v2)] text-white shadow-soft',
        className,
      )}
    >
      <BookOpen className="size-4" />
    </span>
  );
}

export function Missing({ list }: { list: string[] }) {
  return list.length ? (
    <p className="flex gap-1.5 text-[12px] text-warn">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>Still needed: {list.join(', ')}</span>
    </p>
  ) : null;
}

export function Field({
  label,
  must,
  optional,
  hint,
  wide,
  children,
}: {
  label: string;
  must?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={cn('grid content-start gap-1 text-[13px]', wide && 'sm:col-span-2')}>
      <span className="font-medium text-fg">
        {label}
        {must ? (
          <>
            <span className="ml-0.5 text-danger" aria-hidden>
              *
            </span>
            <span className="sr-only"> (mandatory)</span>
          </>
        ) : optional ? (
          <span className="ml-1.5 text-[11.5px] font-normal text-fg-3">optional</span>
        ) : null}
      </span>
      {children}
      {hint ? <span className="text-[12px] text-fg-3">{hint}</span> : null}
    </label>
  );
}

export function Choose({
  value,
  onChange,
  children,
  ...rest
}: { value: string; onChange: (v: string) => void; children: ReactNode } & Omit<
  React.ComponentProps<'select'>,
  'value' | 'onChange'
>) {
  return (
    <select
      {...rest}
      className={cn(input, rest.className)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  );
}
export const LangOptions = ({ langs }: { langs: Desk['langs'] }) => (
  <>
    {(['india', 'world'] as const).map((r) => (
      <optgroup key={r} label={r === 'india' ? 'Languages of India' : 'Languages of the world'}>
        {langs
          .filter((l) => l.region === r && l.on)
          .map((l) => (
            <option key={l.id} value={l.id}>
              {l.own === l.name ? l.name : `${l.name} · ${l.own}`}
            </option>
          ))}
      </optgroup>
    ))}
  </>
);
export const GenreOptions = ({
  genres,
  parent = null,
}: {
  genres: Desk['genres'];
  parent?: string | null;
}) => (
  <>
    {genres
      .filter((g) => g.parent === parent && g.on)
      .map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
  </>
);

/** A place to drop files on, or to press and choose them. */
export function Drop({
  label,
  hint,
  accept,
  multiple,
  files,
  onFiles,
  disabled,
}: {
  label: string;
  hint: string;
  accept: string;
  multiple?: boolean;
  files: File[];
  onFiles: (f: File[]) => void;
  disabled?: boolean;
}) {
  const [over, setOver] = useState(false);
  const take = (l: FileList | null) => {
    const f = [...(l ?? [])];
    if (f.length) onFiles(multiple ? f : f.slice(0, 1));
  };
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) take(e.dataTransfer.files);
      }}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-4 text-[13px] transition focus-within:border-accent',
        over ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent/50',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--v1-ink)] to-[var(--v2)] text-white">
        <FileText className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-fg">{label}</span>
        <span className="block truncate text-fg-3">
          {files.length === 1 ? files[0]!.name : files.length ? `${files.length} files chosen` : hint}
        </span>
      </span>
      <input
        type="file"
        className="sr-only"
        aria-label={label}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}

export function Progress({ done, of, label }: { done: number; of: number; label: string }) {
  const share = of ? Math.round((100 * done) / of) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={share} aria-valuemin={0} aria-valuemax={100}>
      <div className="flex justify-between text-[12px] text-fg-2">
        <span className="min-w-0 truncate">{label}</span>
        <span className="num">{share}%</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--v1)] to-[var(--v2)] transition-[width]"
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  );
}

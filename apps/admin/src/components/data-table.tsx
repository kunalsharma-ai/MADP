'use client';

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ExternalLink,
  ListFilter,
  Plus,
  Rows3,
  Search,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { clearShown, setShown } from '@/lib/table-view';
import {
  addDays,
  dayKey,
  describe,
  firstDir,
  graphColumns,
  inferColumns,
  matches,
  order as sortRows,
  passes,
  rangeOf,
  soundFilters,
  type CellValue,
  type ColFilter,
  type Filters,
  type RowValues,
  type SortBy,
} from '@/lib/table-engine';
import { TableGraphs } from './table-graphs';

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const SIZES = [25, 50, 100];
const n = (x: number) => x.toLocaleString('en-IN');

/** A list the API pages and sorts itself: the headings, filters and search change the address, for the whole list. */
export interface RemoteTable {
  path: string;
  /** The current search params. Changing anything here goes back to page 1. */
  params: Record<string, string | undefined>;
  sort?: { by?: string | undefined; dir?: string | undefined; byParam?: string; dirParam?: string };
  search?: { param: string; placeholder: string };
  cols: Record<
    number,
    {
      /** The API's name for sorting by this column. */
      sort?: string;
      /** Start with the biggest or newest. */
      desc?: boolean;
      /** What the filter is about, when it is not the heading itself (priority, under "Ticket"). */
      label?: string;
      filter?:
        | { kind: 'choice'; param: string; options: { value: string; label: string }[] }
        | { kind: 'num'; min: string; max: string }
        | { kind: 'date'; from: string; to: string }
        | { kind: 'text'; param: string; placeholder?: string };
    }
  >;
  /** Params to drop when the page or a filter changes (besides "page"). */
  pageParam?: string;
}

export interface TableProps {
  head: ReactNode[];
  children: ReactNode;
  /** The list's name in plain words ("surveys"). Turns on the full tools: graphs, saved views, the side panel. */
  name?: string;
  /** The list goes on over more pages than the browser has: how many rows there are in all. */
  total?: number;
  /** Like total, when the screen only knows that there is more (older or newer) than it got. */
  partial?: boolean;
  remote?: RemoteTable;
  /** Shown in place of rows when there are none. A remote list keeps its filters in sight then. */
  empty?: ReactNode;
  /** Number cards and graphs above the rows. Default: graphs for a named list. */
  graphs?: 'all' | 'cards' | 'graphs' | 'none';
  /** A click on a row opens it in the side panel. Default: on for a named list. */
  detail?: boolean;
  /** Search, filter and sort tools. Default: on when the table has enough rows to need them. */
  tools?: boolean;
  /** Keep the first column in sight while scrolling sideways. Default: on for six columns or more. */
  pin?: boolean;
  /** Ties the Download button (DownloadMenu table="...") to the rows shown here. Default: the name. */
  id?: string;
}

// ---- reading the cells ------------------------------------------------------------------------------------------

/** What a cell shows, as text. Buttons count only when they are all there is (a status badge that explains itself). */
function readCell(td: HTMLElement): CellValue {
  const raw =
    td.dataset.v ??
    td.querySelector<HTMLElement>('[data-v]')?.dataset.v ??
    td.querySelector('time')?.dateTime;
  // The screen says what the cell is about (a status with a picker under it).
  if (td.dataset.t)
    return {
      head: td.dataset.t,
      full: `${td.dataset.t} ${td.querySelector('select')?.selectedOptions[0]?.textContent ?? ''}`,
    };
  const sel = td.querySelector('select');
  if (sel) {
    const label = sel.selectedOptions[0]?.textContent?.trim() ?? '';
    return { head: label, full: label };
  }
  if (td.querySelector('input, textarea')) return { head: '', full: '', control: true };
  const collect = (buttons: boolean) => {
    const out: string[] = [];
    const walk = (el: Node) => {
      for (const c of el.childNodes) {
        if (c.nodeType === 3) {
          const t = c.textContent!.replace(/\s+/g, ' ').trim();
          if (t) out.push(t);
        } else if (c instanceof HTMLElement) {
          if (c.hidden || c.classList.contains('sr-only') || c.getAttribute('aria-hidden') === 'true')
            continue;
          if (!buttons && (c.tagName === 'BUTTON' || c.getAttribute('role') === 'dialog')) continue;
          walk(c);
        }
      }
    };
    walk(td);
    return out;
  };
  let parts = collect(false);
  const onlyButtons = !parts.length;
  if (onlyButtons) parts = collect(true);
  // "+" and "90" or "3" and "%" drawn as separate pieces of one line belong together.
  const line = td.querySelector('p, div, br, .block') ? (parts[0] ?? '') : parts.join(' ');
  const v: CellValue = { head: line.length > 60 ? (parts[0] ?? '') : line, full: parts.join(' ') };
  if (raw) v.raw = raw;
  return v;
}

const sameRows = (a: Map<string, RowValues>, b: Map<string, RowValues>) =>
  a.size === b.size &&
  [...b].every(([k, r]) => {
    const o = a.get(k);
    return (
      !!o &&
      o.length === r.length &&
      o.every((c, i) => c.full === r[i]!.full && c.head === r[i]!.head && c.raw === r[i]!.raw)
    );
  });

/** Rows out of mapped lists and fragments, each with a stable key. */
function flatRows(children: ReactNode): ReactElement[] {
  const out: ReactElement[] = [];
  const walk = (nodes: ReactNode, prefix: string) =>
    Children.toArray(nodes).forEach((c, i) => {
      if (!isValidElement<{ children?: ReactNode }>(c)) return;
      const key = `${prefix}${c.key ?? i}`;
      if (c.type === Fragment) walk(c.props.children, `${key}/`);
      else out.push(<Fragment key={key}>{c}</Fragment>);
    });
  walk(children, '');
  return out;
}

interface Saved {
  views: { name: string; filters: Filters; sort: SortBy | null; q: string }[];
  hide: number[];
  dense: boolean;
  size: number;
  graphs: boolean;
}
const FRESH: Saved = { views: [], hide: [], dense: false, size: SIZES[0]!, graphs: true };

function load(key: string, cols: number): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Saved> & { cols?: number };
    // The screen got other columns since: numbers no longer point at the same ones.
    if (s.cols !== cols) return FRESH;
    return {
      views: (Array.isArray(s.views) ? s.views : []).slice(0, 20).map((v) => ({
        name: String(v.name).slice(0, 40),
        filters: soundFilters(v.filters, cols),
        sort:
          v.sort && Number.isInteger(v.sort.col) && v.sort.col < cols
            ? { col: v.sort.col, dir: v.sort.dir === 1 ? 1 : -1 }
            : null,
        q: String(v.q ?? ''),
      })),
      hide: (Array.isArray(s.hide) ? s.hide : []).filter((i) => Number.isInteger(i) && i > 0 && i < cols),
      dense: !!s.dense,
      size: SIZES.includes(s.size!) ? s.size! : SIZES[0]!,
      graphs: s.graphs !== false,
    };
  } catch {
    return FRESH;
  }
}

type Pop = { kind: 'filter' | 'cols' | 'save'; col?: number; at: DOMRect } | null;

/**
 * The one table of the console. A screen gives the headings and the rows as before; this reads what the cells show
 * and adds sorting, search, a filter per column, a calendar, column choice, pages, graphs and a side panel. All of it
 * runs in the browser on rows that are already there, so it asks nothing more of the server.
 */
export function DataTable(p: TableProps) {
  const { head, children, name, total, remote } = p;
  const auto = useId();
  const id = p.id ?? name ?? auto;
  const rows = useMemo(() => flatRows(children), [children]);
  const keys = useMemo(() => rows.map((r) => String(r.key)), [rows]);
  const tbody = useRef<HTMLTableSectionElement>(null);
  const thead = useRef<HTMLTableRowElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [moving, move] = useTransition();

  const [data, setData] = useState<Map<string, RowValues>>(() => new Map());
  const [labels, setLabels] = useState<string[]>([]);
  /** Rows and headings do not line up (several rows per item): keep the look, leave the tools off. */
  const [odd, setOdd] = useState(false);
  const [saved, setSaved] = useState<Saved>(FRESH);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const [sort, setSort] = useState<SortBy | null>(null);
  const [page, setPage] = useState(1);
  const [pop, setPop] = useState<Pop>(null);
  const [side, setSide] = useState<string | null>(null);

  const ready = data.size > 0;
  const full = !!name;
  const more = !!p.partial || (total !== undefined && total > rows.length);
  const tools = !odd && ready && (p.tools ?? (full || rows.length >= 8));
  const store = `madp-table:${typeof name === 'string' ? name : ''}:${head.length}`;
  useEffect(() => {
    if (full) setSaved(load(store, head.length));
  }, [full, store, head.length]);
  const keep = (next: Partial<Saved>) => {
    const s = { ...saved, ...next };
    setSaved(s);
    if (!full) return;
    try {
      localStorage.setItem(store, JSON.stringify({ ...s, cols: head.length }));
    } catch {
      /* private window or full storage: the choice lasts until the page closes */
    }
  };

  const values = useMemo(() => keys.map((k) => data.get(k)), [keys, data]);
  const known = useMemo(() => values.filter((v): v is RowValues => !!v), [values]);
  const cols = useMemo(() => inferColumns(known, labels), [known, labels]);

  // ---- which rows, in which order
  const match = useMemo(() => {
    const idx = rows.map((_, i) => i);
    if (!tools || remote) return idx;
    const hit = idx.filter((i) => {
      const v = values[i];
      return !v || (matches(v, q) && passes(v, filters));
    });
    return sortRows(values, hit, sort ? (cols[sort.col]?.kind ?? 'none') : 'none', sort);
  }, [rows, tools, remote, values, q, filters, sort, cols]);
  const paged = !remote && !more && !odd && match.length > SIZES[0]!;
  const size = paged ? saved.size : Math.max(1, match.length);
  const pages = Math.max(1, Math.ceil(match.length / size));
  const now = Math.min(page, pages);
  const visible = useMemo(() => match.slice((now - 1) * size, now * size), [match, now, size]);
  const drawn = useMemo(() => {
    const on = new Set(visible);
    return [...visible, ...rows.map((_, i) => i).filter((i) => !on.has(i))];
  }, [visible, rows]);

  useEffect(() => {
    setShown(id, rows.length, match, visible);
    return () => clearShown(id);
  }, [id, rows.length, match, visible]);

  // ---- after every draw: read new rows, then mark cells (kind, label, hidden). React does not own these marks.
  const hide = saved.hide;
  useIsoLayout(() => {
    const body = tbody.current;
    if (!body) return;
    const trs = [...body.children] as HTMLTableRowElement[];
    const ths = [...(thead.current?.cells ?? [])];
    const texts = ths.map((th) => (th.querySelector('[data-label]') ?? th).textContent?.trim() ?? '');
    if (texts.join('\n') !== labels.join('\n')) setLabels(texts);
    const bad = trs.length !== rows.length;
    if (bad !== odd) setOdd(bad);
    if (bad) {
      for (const tr of trs) tr.hidden = false;
      return;
    }
    const next = new Map<string, RowValues>();
    trs.forEach((tr, at) => {
      const i = drawn[at];
      if (i === undefined) return;
      const off = at >= visible.length;
      if (tr.hidden !== off) tr.hidden = off;
      const cells = [...tr.cells];
      const whole = cells.length === ths.length && cells.every((c) => c.colSpan === 1);
      if (!whole) return;
      next.set(keys[i]!, cells.map(readCell));
      cells.forEach((td, c) => {
        const kind = cols[c]?.kind ?? 'none';
        if (td.dataset.k !== kind) td.dataset.k = kind;
        // On a phone card these take the whole width: the name, long text and rows of buttons.
        const text = next.get(keys[i]!)![c]!;
        const main = c === 0 || (c === 1 && !!next.get(keys[i]!)![0]!.control);
        const wide = main
          ? 'main'
          : kind === 'none' || text.full.length > 22 || /@|\*\*/.test(text.full)
            ? 'long'
            : '';
        if ((td.dataset.w ?? '') !== wide) {
          if (wide) td.dataset.w = wide;
          else delete td.dataset.w;
        }
        const label = texts[c] ?? '';
        if (label ? td.dataset.l !== label : td.dataset.l !== undefined) {
          if (label) td.dataset.l = label;
          else delete td.dataset.l;
        }
        const gone = hide.includes(c);
        if (gone !== (td.dataset.off !== undefined)) {
          if (gone) td.dataset.off = '';
          else delete td.dataset.off;
        }
      });
    });
    if (!sameRows(data, next)) setData(next);
  });

  // ---- changes
  const go = useCallback(
    (change: Record<string, string | undefined>) => {
      if (!remote) return;
      const drop = remote.pageParam ?? 'page';
      const all = { ...remote.params, ...change };
      const s = new URLSearchParams(
        Object.entries(all).filter((e): e is [string, string] => !!e[1] && e[0] !== drop),
      ).toString();
      move(() => router.push(s ? `${remote.path}?${s}` : remote.path, { scroll: false }));
    },
    [remote, router],
  );
  const top = () => wrap.current?.scrollTo({ top: 0 });
  const filter = (c: number, f: ColFilter | null) => {
    setFilters((cur) => {
      const nx = { ...cur };
      const blank =
        !f ||
        (f.kind === 'set' && !f.any.length) ||
        (f.kind === 'text' && !f.has.trim()) ||
        (f.kind === 'num' && f.min === undefined && f.max === undefined);
      if (blank) delete nx[c];
      else nx[c] = f;
      return nx;
    });
    setPage(1);
    top();
  };
  const sortBy = remote?.sort?.byParam ?? 'sort';
  const sortDir = remote?.sort?.dirParam ?? 'dir';
  const press = (c: number) => {
    if (remote) {
      const r = remote.cols[c];
      if (!r?.sort) return;
      const on = remote.sort?.by === r.sort;
      const dir = on ? (remote.sort?.dir === 'asc' ? 'desc' : 'asc') : r.desc ? 'desc' : 'asc';
      return go({ [sortBy]: r.sort, [sortDir]: dir });
    }
    const first = firstDir(cols[c]!.kind);
    setSort((s) =>
      s?.col !== c ? { col: c, dir: first } : s.dir === first ? { col: c, dir: first === 1 ? -1 : 1 } : null,
    );
    setPage(1);
    top();
  };
  const sortOf = (c: number): 1 | -1 | 0 => {
    if (remote)
      return remote.cols[c]?.sort && remote.sort?.by === remote.cols[c]!.sort
        ? remote.sort?.dir === 'asc'
          ? 1
          : -1
        : 0;
    return sort?.col === c ? sort.dir : 0;
  };
  const canSort = (c: number) =>
    remote ? !!remote.cols[c]?.sort : !odd && rows.length > 2 && !!cols[c] && cols[c]!.kind !== 'none';
  const canFilter = (c: number) =>
    remote ? !!remote.cols[c]?.filter : tools && !!cols[c] && cols[c]!.kind !== 'none';
  const remoteOn = (c: number) => {
    const f = remote?.cols[c]?.filter;
    if (!f) return null;
    const v = remote!.params;
    if (f.kind === 'choice')
      return f.options.find((o) => o.value === v[f.param])?.label ?? (v[f.param] || null);
    if (f.kind === 'text') return v[f.param] || null;
    const [a, b] = f.kind === 'num' ? [v[f.min], v[f.max]] : [v[f.from], v[f.to]];
    return a || b ? (a && b ? (a === b ? a : `${a} to ${b}`) : a ? `from ${a}` : `up to ${b}`) : null;
  };
  const remoteClear = (c: number): Record<string, undefined> => {
    const f = remote!.cols[c]!.filter!;
    if (f.kind === 'choice' || f.kind === 'text') return { [f.param]: undefined };
    return f.kind === 'num'
      ? { [f.min]: undefined, [f.max]: undefined }
      : { [f.from]: undefined, [f.to]: undefined };
  };
  const filterOn = (c: number) => (remote ? !!remoteOn(c) : !!filters[c]);
  const dateCol = remote
    ? Object.entries(remote.cols).find(([, c]) => c.filter?.kind === 'date')?.[0]
    : cols.findIndex((c) => c.kind === 'date');
  const date = dateCol === undefined ? -1 : Number(dateCol);

  const chips = remote
    ? Object.keys(remote.cols)
        .map(Number)
        .filter((c) => remoteOn(c))
        .map((c) => ({
          key: c,
          text: `${remote.cols[c]!.label ?? labels[c] ?? ''}: ${remoteOn(c)}`,
          off: () => go(remoteClear(c)),
        }))
    : Object.entries(filters).map(([c, f]) => ({
        key: Number(c),
        text: describe(labels[Number(c)] ?? '', f),
        off: () => filter(Number(c), null),
      }));
  const clear = () => {
    if (remote) {
      const off: Record<string, undefined> = {};
      for (const c of Object.keys(remote.cols).map(Number))
        if (remote.cols[c]!.filter) Object.assign(off, remoteClear(c));
      if (remote.search) off[remote.search.param] = undefined;
      return go(off);
    }
    setFilters({});
    setQ('');
    setPage(1);
  };
  const searchOn = remote ? !!(remote.search && remote.params[remote.search.param]) : !!q.trim();

  const graphMode = p.graphs ?? (full ? 'graphs' : 'none');
  const graphable = useMemo(() => {
    const g = graphColumns(labels, cols);
    return (
      graphMode !== 'none' &&
      known.length >= 4 &&
      (g.state !== undefined || g.by !== undefined || g.date !== undefined)
    );
  }, [graphMode, labels, cols, known.length]);
  const graphRows = useMemo(
    () => match.map((i) => values[i]).filter((v): v is RowValues => !!v),
    [match, values],
  );

  // A card or slice of a remote list asks the API for the whole list with that choice.
  const choice = (c: number, label: string) => {
    const f = remote?.cols[c]?.filter;
    const is = (x: string) => x.toLowerCase().replaceAll('_', ' ') === label.toLowerCase();
    return f?.kind === 'choice' ? f.options.find((o) => is(o.value) || is(o.label)) : undefined;
  };
  const remotePicked: Filters = {};
  if (remote)
    for (const [c, r] of Object.entries(remote.cols)) {
      const f = r.filter;
      const on = f?.kind === 'choice' ? remote.params[f.param] : undefined;
      if (!on) continue;
      const shown = known
        .map((v) => v[Number(c)]?.head ?? '')
        .find((h) => choice(Number(c), h)?.value === on);
      remotePicked[Number(c)] = { kind: 'set', any: [shown ?? on] };
    }
  const remotePress = (c: number, f: ColFilter | null) => {
    const r = remote?.cols[c]?.filter;
    if (r?.kind === 'choice') {
      const o = f?.kind === 'set' ? choice(c, f.any[0] ?? '') : undefined;
      if (!f || o) go({ [r.param]: o?.value });
    } else if (r?.kind === 'text') go({ [r.param]: f?.kind === 'set' ? f.any[0] : undefined });
    else if (r?.kind === 'date' && f?.kind === 'date') go({ [r.from]: f.from, [r.to]: f.to });
  };

  const detail = (p.detail ?? full) && !odd && ready;
  const views = full && !remote && !more;
  const sideRow = side ? rows.findIndex((r) => r.key === side) : -1;
  const pinned = p.pin ?? head.length >= 6;
  const cards = head.length >= 4;
  const noun = name ?? 'rows';
  const open = (kind: 'filter' | 'cols' | 'save', e: React.MouseEvent, col?: number) => {
    const at = e.currentTarget.getBoundingClientRect();
    setPop((cur) =>
      cur?.kind === kind && cur.col === col ? null : { kind, at, ...(col === undefined ? {} : { col }) },
    );
  };

  return (
    <div
      data-table-box
      className={cn('min-w-0', moving && 'opacity-60 transition-opacity')}
      aria-busy={moving}
    >
      {tools || (remote && !odd) ? (
        <div className="grid gap-2.5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {remote ? (
              remote.search ? (
                <RemoteSearch
                  key={remote.params[remote.search.param] ?? ''}
                  value={remote.params[remote.search.param] ?? ''}
                  placeholder={remote.search.placeholder}
                  onGo={(v) => go({ [remote.search!.param]: v || undefined })}
                />
              ) : null
            ) : (
              <SearchBox
                value={q}
                placeholder={`Search ${more ? 'this page' : noun}`}
                onChange={(v) => {
                  setQ(v);
                  setPage(1);
                }}
              />
            )}
            {date >= 0 ? (
              <button
                type="button"
                className={cn('dt-btn max-sm:flex-1', filterOn(date) && 'on')}
                onClick={(e) => open('filter', e, date)}
                aria-haspopup="dialog"
              >
                <CalendarDays className="size-4" aria-hidden />
                {filterOn(date)
                  ? (chips
                      .find((c) => c.key === date)
                      ?.text.split(': ')
                      .slice(1)
                      .join(': ') ?? 'Date')
                  : 'Any date'}
              </button>
            ) : null}
            {head.length > 4 ? (
              <button
                type="button"
                className={cn('dt-btn max-sm:flex-1', hide.length && 'on')}
                onClick={(e) => open('cols', e)}
                aria-haspopup="dialog"
              >
                <Columns3 className="size-4" aria-hidden /> Columns
              </button>
            ) : null}
            {full ? (
              <button
                type="button"
                className={cn('dt-btn dt-big', saved.dense && 'on')}
                aria-pressed={saved.dense}
                title="Fit more rows on the screen"
                onClick={() => keep({ dense: !saved.dense })}
              >
                <Rows3 className="size-4" aria-hidden /> Compact
              </button>
            ) : null}
            {graphable ? (
              <button
                type="button"
                className={cn('dt-btn max-sm:flex-1', saved.graphs && 'on')}
                aria-pressed={saved.graphs}
                onClick={() => keep({ graphs: !saved.graphs })}
              >
                <BarChart3 className="size-4" aria-hidden /> Graphs
              </button>
            ) : null}
          </div>
          {views && (saved.views.length || chips.length || searchOn || sort) ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {saved.views.map((v, i) => (
                <span
                  key={v.name}
                  className="inline-flex items-center rounded-full border border-border bg-surface text-[12.5px] font-medium text-fg-2"
                >
                  <button
                    type="button"
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full pl-3 pr-1.5 hover:text-fg"
                    onClick={() => {
                      setFilters(v.filters);
                      setSort(v.sort);
                      setQ(v.q);
                      setPage(1);
                    }}
                  >
                    <Bookmark className="size-3.5 text-accent" aria-hidden /> {v.name}
                  </button>
                  <button
                    type="button"
                    className="mr-1 rounded-full p-1.5 text-fg-3 hover:bg-surface-2 hover:text-danger"
                    aria-label={`Delete the view ${v.name}`}
                    onClick={() => keep({ views: saved.views.filter((_, j) => j !== i) })}
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))}
              {chips.length || searchOn || sort ? (
                <button
                  type="button"
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed border-border px-3 text-[12.5px] font-medium text-fg-2 hover:border-accent hover:text-accent"
                  onClick={(e) => open('save', e)}
                >
                  <Plus className="size-3.5" aria-hidden /> Save this view
                </button>
              ) : null}
            </div>
          ) : null}
          {chips.length || searchOn ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={c.off}
                  aria-label={`Remove the filter ${c.text}`}
                  className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[12.5px] font-semibold text-accent"
                >
                  <span className="truncate">{c.text}</span>
                  <X className="size-3 shrink-0" aria-hidden />
                </button>
              ))}
              <button
                type="button"
                onClick={clear}
                className="min-h-8 px-2 text-[12.5px] font-semibold text-danger hover:underline"
              >
                Clear all
              </button>
            </div>
          ) : null}
          {more && !remote ? (
            <p className="text-[12.5px] text-fg-3">
              Search, sort and graphs here work on the {n(rows.length)} {noun} of this page
              {total === undefined ? '' : `, out of ${n(total)}`}. The pages below hold the rest.
            </p>
          ) : null}
        </div>
      ) : null}
      {graphable && saved.graphs && !odd ? (
        <TableGraphs
          rows={graphRows}
          all={known}
          heads={labels}
          cols={cols}
          filters={remote ? remotePicked : filters}
          onFilter={remote ? remotePress : filter}
          noun={more ? 'on this page' : noun}
          scope={more ? 'on this page' : ''}
          mode={graphMode as 'all' | 'cards' | 'graphs'}
          canFilter={(c) => canFilter(c) && (!remote || remote.cols[c]?.filter?.kind !== 'num')}
        />
      ) : null}
      <div
        ref={wrap}
        onScroll={(e) => e.currentTarget.toggleAttribute('data-moved', e.currentTarget.scrollLeft > 4)}
        className={cn('dt-wrap', (tools || remote) && 'border-t border-border')}
        data-tall={visible.length > 12 ? '' : undefined}
        data-cards={cards ? '' : undefined}
      >
        <table
          className="dt"
          data-dense={saved.dense ? '' : undefined}
          data-pin={pinned ? '' : undefined}
          data-cards={cards ? '' : undefined}
          data-open={detail ? '' : undefined}
          data-cut={!ready && !more && !remote && rows.length > SIZES[0]! ? '' : undefined}
        >
          <thead>
            <tr ref={thead}>
              {head.map((h, c) => {
                const dir = sortOf(c);
                return (
                  <th
                    key={c}
                    scope="col"
                    data-k={cols[c]?.kind}
                    data-off={hide.includes(c) ? '' : undefined}
                    aria-sort={dir ? (dir > 0 ? 'ascending' : 'descending') : undefined}
                  >
                    {canSort(c) || canFilter(c) ? (
                      <span className="dt-h">
                        {canSort(c) && typeof h === 'string' ? (
                          <button
                            type="button"
                            className={dir ? 'on' : ''}
                            onClick={() => press(c)}
                            title={`Sort by ${h.toLowerCase()}`}
                          >
                            <span data-label>{h}</span>
                            {dir ? (
                              dir > 0 ? (
                                <ArrowUp aria-hidden />
                              ) : (
                                <ArrowDown aria-hidden />
                              )
                            ) : (
                              <ArrowUpDown aria-hidden />
                            )}
                          </button>
                        ) : (
                          <>
                            <span data-label className="px-1.5">
                              {h}
                            </span>
                            {canSort(c) ? (
                              <button
                                type="button"
                                className={dir ? 'on' : ''}
                                onClick={() => press(c)}
                                aria-label="Sort by this column"
                              >
                                {dir ? (
                                  dir > 0 ? (
                                    <ArrowUp aria-hidden />
                                  ) : (
                                    <ArrowDown aria-hidden />
                                  )
                                ) : (
                                  <ArrowUpDown aria-hidden />
                                )}
                              </button>
                            ) : null}
                          </>
                        )}
                        {canFilter(c) ? (
                          <button
                            type="button"
                            className={cn('dt-f', filterOn(c) && 'on')}
                            aria-label={`Filter ${remote?.cols[c]?.label ?? labels[c] ?? 'this column'}`}
                            aria-haspopup="dialog"
                            onClick={(e) => open('filter', e, c)}
                          >
                            <ListFilter aria-hidden />
                          </button>
                        ) : null}
                      </span>
                    ) : (
                      <span data-label>{h}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody
            ref={tbody}
            onClick={
              detail
                ? (e) => {
                    const t = e.target as HTMLElement;
                    // A portal (dialog, menu) opened from a row sends its clicks here too: only real cells count.
                    if (!tbody.current?.contains(t)) return;
                    if (
                      t.closest(
                        'a, button, input, select, textarea, label, summary, details, [role=dialog], [role=button]',
                      )
                    )
                      return;
                    if (window.getSelection()?.toString()) return;
                    const tr = t.closest('tr');
                    const at = tr ? [...tbody.current.children].indexOf(tr) : -1;
                    const i = drawn[at];
                    if (i !== undefined && data.has(keys[i]!)) setSide(keys[i]!);
                  }
                : undefined
            }
          >
            {drawn.map((i) => rows[i])}
          </tbody>
        </table>
      </div>
      {!rows.length && p.empty ? p.empty : null}
      {tools && !remote && !match.length ? (
        <div className="px-6 py-12 text-center">
          <p className="text-[15px] font-semibold text-fg">No {more ? 'rows on this page' : noun} match</p>
          <p className="mt-1 text-[13px] text-fg-3">Try a wider date, or remove one filter.</p>
          <button type="button" className="dt-btn mt-4" onClick={clear}>
            Clear all filters
          </button>
        </div>
      ) : null}
      {paged || (tools && !remote && !more && full && match.length > 0) ? (
        <Pages
          total={match.length}
          of={rows.length}
          noun={noun}
          page={now}
          pages={pages}
          size={size}
          paged={paged}
          onSize={(s) => {
            keep({ size: s });
            setPage(1);
          }}
          onPage={(x) => {
            setPage(x);
            top();
          }}
        />
      ) : null}
      {pop ? (
        <Popover at={pop.at} wide={isDate(pop, remote, cols)} label={pop.kind} onClose={() => setPop(null)}>
          {pop.kind === 'cols' ? (
            <>
              <p className="mb-2 font-semibold">Show these columns</p>
              {labels.map((l, c) =>
                c === 0 || !l ? null : (
                  <label key={c} className="dt-opt">
                    <input
                      type="checkbox"
                      checked={!hide.includes(c)}
                      onChange={(e) =>
                        keep({ hide: e.target.checked ? hide.filter((x) => x !== c) : [...hide, c] })
                      }
                    />
                    {l}
                  </label>
                ),
              )}
              {hide.length ? (
                <button type="button" className="dt-btn mt-2 w-full" onClick={() => keep({ hide: [] })}>
                  Show all columns
                </button>
              ) : null}
            </>
          ) : pop.kind === 'save' ? (
            <SaveView
              taken={saved.views.map((v) => v.name)}
              onSave={(nm) => {
                keep({
                  views: [...saved.views.filter((v) => v.name !== nm), { name: nm, filters, sort, q }],
                });
                setPop(null);
              }}
            />
          ) : remote ? (
            <RemoteFilter
              label={remote.cols[pop.col!]!.label ?? labels[pop.col!] ?? ''}
              filter={remote.cols[pop.col!]!.filter!}
              params={remote.params}
              onGo={(x) => {
                setPop(null);
                go(x);
              }}
            />
          ) : (
            <LocalFilter
              label={labels[pop.col!] ?? ''}
              kind={cols[pop.col!]!.kind}
              value={filters[pop.col!]}
              counts={countsFor(pop.col!, known, filters, q)}
              onChange={(f) => filter(pop.col!, f)}
              onClose={() => setPop(null)}
            />
          )}
        </Popover>
      ) : null}
      {side && sideRow >= 0 && values[sideRow] ? (
        <SidePanel
          labels={labels}
          values={values[sideRow]!}
          link={() =>
            tbody.current?.children[drawn.indexOf(sideRow)]
              ?.querySelector<HTMLAnchorElement>('a[href]')
              ?.getAttribute('href') ?? null
          }
          onClose={() => setSide(null)}
          onStep={(d) => {
            const at = match.indexOf(sideRow) + d;
            if (match[at] === undefined) return;
            setPage(Math.floor(at / size) + 1);
            setSide(keys[match[at]!]!);
          }}
          at={match.indexOf(sideRow) + 1}
          of={match.length}
        />
      ) : null}
    </div>
  );
}

const isDate = (pop: NonNullable<Pop>, remote: RemoteTable | undefined, cols: { kind: string }[]) =>
  pop.kind === 'filter' &&
  (remote ? remote.cols[pop.col!]?.filter?.kind === 'date' : cols[pop.col!]?.kind === 'date');

/** How many rows each choice would show, with the other filters on. */
function countsFor(c: number, rows: RowValues[], filters: Filters, q: string) {
  const rest = { ...filters };
  delete rest[c];
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = r[c]?.head;
    if (!k || k === '—') continue;
    m.set(k, (m.get(k) ?? 0) + (matches(r, q) && passes(r, rest) ? 1 : 0));
  }
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function SearchBox({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="relative min-w-0 flex-[1_1_220px]">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-3 size-4 text-fg-3" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-fg-3 focus:border-accent"
      />
    </label>
  );
}

function RemoteSearch({
  value,
  placeholder,
  onGo,
}: {
  value: string;
  placeholder: string;
  onGo: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  return (
    <form
      role="search"
      className="flex min-w-0 flex-[1_1_260px] gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onGo(v.trim());
      }}
    >
      <SearchBox value={v} placeholder={placeholder} onChange={setV} />
      <button className="dt-btn">Search</button>
    </form>
  );
}

function Pages({
  total,
  of,
  noun,
  page,
  pages,
  size,
  paged,
  onPage,
  onSize,
}: {
  total: number;
  of: number;
  noun: string;
  page: number;
  pages: number;
  size: number;
  paged: boolean;
  onPage: (p: number) => void;
  onSize: (s: number) => void;
}) {
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((x) => x >= 1 && x <= pages);
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-5 py-3 text-[13px] text-fg-3"
    >
      <p>
        Showing{' '}
        <b className="text-fg-2">
          {n((page - 1) * size + 1)}–{n(Math.min(total, page * size))}
        </b>{' '}
        of <b className="text-fg-2">{n(total)}</b> {noun}
        {total < of ? `, filtered from ${n(of)}` : ''}
      </p>
      {paged ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Rows per page">
            <span>Rows</span>
            {SIZES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === size}
                className={cn('dt-btn !h-9 !px-2.5', s === size && 'on')}
                onClick={() => onSize(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="dt-btn !h-9 !px-2"
              disabled={page <= 1}
              onClick={() => onPage(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            {near.map((x, i) => (
              <span key={x} className="flex items-center gap-1.5">
                {i > 0 && x - near[i - 1]! > 1 ? <span>…</span> : null}
                <button
                  type="button"
                  aria-current={x === page ? 'page' : undefined}
                  className={cn('dt-btn !h-9 min-w-9 !px-2', x === page && 'on')}
                  onClick={() => onPage(x)}
                >
                  {x}
                </button>
              </span>
            ))}
            <button
              type="button"
              className="dt-btn !h-9 !px-2"
              disabled={page >= pages}
              onClick={() => onPage(page + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </nav>
  );
}

/** A small card on top of the page, so a scrolling table never cuts it. On a phone it rises from the bottom. */
function Popover({
  at,
  wide,
  label,
  onClose,
  children,
}: {
  at: DOMRect;
  wide: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.left, top: at.bottom + 6 });
  useIsoLayout(() => {
    const b = box.current;
    if (!b) return;
    const left = Math.max(10, Math.min(at.left, window.innerWidth - b.offsetWidth - 10));
    const top = Math.max(10, Math.min(at.bottom + 6, window.innerHeight - b.offsetHeight - 10));
    setPos((p) => (p.left === left && p.top === top ? p : { left, top }));
  });
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    if (window.innerWidth > 700) box.current?.querySelector<HTMLElement>('input, button')?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!box.current?.contains(t) && !t.closest?.('[aria-haspopup=dialog]')) onClose();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
    // onClose is a fresh function every draw; the card is set up once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={label}
      className="dt-pop"
      data-wide={wide ? '' : undefined}
      style={pos}
    >
      {children}
    </div>,
    document.body,
  );
}

function SaveView({ taken, onSave }: { taken: string[]; onSave: (name: string) => void }) {
  const [v, setV] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onSave(v.trim());
      }}
    >
      <label className="block font-semibold">
        Name this view
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          maxLength={40}
          placeholder="My daily check"
          className="mt-2 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal"
        />
      </label>
      <p className="mt-2 text-[12.5px] text-fg-3">
        Keeps the filters, search and sorting, on this computer only.
        {taken.includes(v.trim()) ? ' A view with this name is replaced.' : ''}
      </p>
      <button className="dt-btn on mt-3 w-full" disabled={!v.trim()}>
        Save
      </button>
    </form>
  );
}

const field = 'h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm';

function LocalFilter({
  label,
  kind,
  value,
  counts,
  onChange,
  onClose,
}: {
  label: string;
  kind: string;
  value: ColFilter | undefined;
  counts: [string, number][];
  onChange: (f: ColFilter | null) => void;
  onClose: () => void;
}) {
  if (kind === 'date') {
    const v = value?.kind === 'date' ? value : undefined;
    return (
      <Calendar
        label={label}
        value={v ? rangeOf(v) : null}
        onPick={(f) => {
          onChange(f ? { kind: 'date', ...f } : null);
          onClose();
        }}
      />
    );
  }
  const set = value?.kind === 'set' ? value.any : [];
  const num = value?.kind === 'num' ? value : undefined;
  const asNum = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
  return (
    <>
      <p className="mb-2 font-semibold">Filter: {label}</p>
      {kind === 'set' ? (
        counts.map(([o, c]) => (
          <label key={o} className="dt-opt">
            <input
              type="checkbox"
              checked={set.includes(o)}
              onChange={(e) =>
                onChange({ kind: 'set', any: e.target.checked ? [...set, o] : set.filter((x) => x !== o) })
              }
            />
            <span className="min-w-0 flex-1 break-words first-letter:uppercase">{o}</span>
            <span className="num text-fg-3">{n(c)}</span>
          </label>
        ))
      ) : kind === 'num' ? (
        <div className="flex gap-2">
          <input
            className={field}
            type="number"
            aria-label={`${label} from`}
            placeholder="From"
            defaultValue={num?.min}
            onChange={(e) => onChange({ kind: 'num', min: asNum(e.target.value), max: num?.max })}
          />
          <input
            className={field}
            type="number"
            aria-label={`${label} up to`}
            placeholder="Up to"
            defaultValue={num?.max}
            onChange={(e) => onChange({ kind: 'num', min: num?.min, max: asNum(e.target.value) })}
          />
        </div>
      ) : (
        <input
          className={field}
          aria-label={`${label} has`}
          placeholder="Type part of it"
          defaultValue={value?.kind === 'text' ? value.has : ''}
          onChange={(e) => onChange({ kind: 'text', has: e.target.value })}
        />
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="dt-btn flex-1"
          onClick={() => {
            onChange(null);
            onClose();
          }}
        >
          Clear
        </button>
        <button type="button" className="dt-btn on flex-1" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}

function RemoteFilter({
  label,
  filter: f,
  params,
  onGo,
}: {
  label: string;
  filter: NonNullable<RemoteTable['cols'][number]['filter']>;
  params: Record<string, string | undefined>;
  onGo: (change: Record<string, string | undefined>) => void;
}) {
  const [a, setA] = useState(
    (f.kind === 'num' ? params[f.min] : f.kind === 'text' ? params[f.param] : '') ?? '',
  );
  const [b, setB] = useState((f.kind === 'num' ? params[f.max] : '') ?? '');
  if (f.kind === 'date') {
    const from = params[f.from];
    const to = params[f.to];
    return (
      <Calendar
        label={label}
        value={from || to ? { from: from ?? to!, to: to ?? dayKey(Date.now()) } : null}
        onPick={(r) => {
          const x = r && rangeOf({ kind: 'date', ...r });
          onGo({ [f.from]: x?.from, [f.to]: x?.to });
        }}
      />
    );
  }
  if (f.kind === 'choice')
    return (
      <>
        <p className="mb-2 font-semibold">Filter: {label}</p>
        {[{ value: '', label: 'Any' }, ...f.options].map((o) => (
          <label key={o.value} className="dt-opt">
            <input
              type="radio"
              name="dt-choice"
              checked={(params[f.param] ?? '') === o.value}
              onChange={() => onGo({ [f.param]: o.value || undefined })}
            />
            <span className="first-letter:uppercase">{o.label}</span>
          </label>
        ))}
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onGo(
          f.kind === 'num'
            ? { [f.min]: a || undefined, [f.max]: b || undefined }
            : { [f.param]: a.trim() || undefined },
        );
      }}
    >
      <p className="mb-2 font-semibold">Filter: {label}</p>
      <div className="flex gap-2">
        <input
          className={field}
          type={f.kind === 'num' ? 'number' : 'text'}
          aria-label={f.kind === 'num' ? `${label} from` : label}
          placeholder={f.kind === 'num' ? 'From' : (f.placeholder ?? 'Type here')}
          value={a}
          onChange={(e) => setA(e.target.value)}
        />
        {f.kind === 'num' ? (
          <input
            className={field}
            type="number"
            aria-label={`${label} up to`}
            placeholder="Up to"
            value={b}
            onChange={(e) => setB(e.target.value)}
          />
        ) : null}
      </div>
      <button className="dt-btn on mt-3 w-full">Show</button>
    </form>
  );
}

const QUICK: [string, number][] = [
  ['Today', 1],
  ['Last 7 days', 7],
  ['Last 30 days', 30],
  ['Last 90 days', 90],
  ['Last year', 365],
];

/** Pick a first and a last day, or one of the usual stretches. */
export function Calendar({
  label,
  value,
  onPick,
}: {
  label: string;
  value: { from: string; to: string } | null;
  onPick: (r: { from: string; to: string; last?: number } | null) => void;
}) {
  const today = dayKey(Date.now());
  const [half, setHalf] = useState<string | null>(null);
  const [month, setMonth] = useState(() => (value?.to ?? today).slice(0, 7));
  const [y, m] = month.split('-').map(Number) as [number, number];
  const shift = (d: number) => setMonth(dayKey(new Date(y, m - 1 + d, 1)).slice(0, 7));
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const [from, to] = half ? [half, half] : value ? [value.from, value.to] : [null, null];
  return (
    <div className="gap-4 sm:grid sm:grid-cols-[124px_1fr]">
      <div className="flex gap-1 max-sm:mb-3 max-sm:overflow-x-auto sm:flex-col">
        {QUICK.map(([t, d]) => (
          <button
            key={t}
            type="button"
            className="whitespace-nowrap rounded-lg px-2.5 py-2 text-left font-medium text-fg-2 hover:bg-surface-2 max-sm:bg-surface-2"
            onClick={() => onPick({ from: addDays(today, 1 - d), to: today, last: d })}
          >
            {t}
          </button>
        ))}
        <button
          type="button"
          className="whitespace-nowrap rounded-lg px-2.5 py-2 text-left font-medium text-danger hover:bg-surface-2 max-sm:bg-surface-2"
          onClick={() => onPick(null)}
        >
          Any date
        </button>
      </div>
      <div>
        <div className="flex items-center justify-between gap-2 font-semibold">
          <button
            type="button"
            className="dt-btn !h-9 !px-2"
            onClick={() => shift(-1)}
            aria-label="Month before"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          {new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))}
          <button
            type="button"
            className="dt-btn !h-9 !px-2"
            onClick={() => shift(1)}
            aria-label="Month after"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mt-2 grid grid-cols-7 text-center">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
            <span key={d} className="py-1 text-[12px] text-fg-3">
              {d}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`x${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const k = `${month}-${String(i + 1).padStart(2, '0')}`;
            return (
              <button
                key={k}
                type="button"
                className="dt-day"
                data-end={k === from || k === to ? '' : undefined}
                data-in={from && to && k > from && k < to ? '' : undefined}
                data-today={k === today ? '' : undefined}
                aria-label={k}
                onClick={() => {
                  if (!half) return setHalf(k);
                  onPick(half < k ? { from: half, to: k } : { from: k, to: half });
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[12.5px] text-fg-3">
          {half
            ? 'Now press the last day. Press the same day again for one day.'
            : `${label}: press the first day, then the last day`}
        </p>
      </div>
    </div>
  );
}

/** One row in full, beside the table. Shows only what the row itself shows, so masked details stay masked. */
function SidePanel({
  labels,
  values,
  link,
  onClose,
  onStep,
  at,
  of,
}: {
  labels: string[];
  values: RowValues;
  link: () => string | null;
  onClose: () => void;
  onStep: (d: number) => void;
  at: number;
  of: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => setHref(link()), [link]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => back?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  const title = values[0]?.head || values[1]?.head || 'Row';
  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-[#0c1426]/35" onClick={onClose} aria-hidden />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="dt-side absolute inset-y-0 right-0 flex w-[min(440px,100vw)] flex-col bg-surface text-fg shadow-lift outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
          <div className="flex items-center gap-1.5 text-[12.5px] text-fg-3">
            <button
              type="button"
              className="dt-btn !h-9 !px-2"
              disabled={at <= 1}
              onClick={() => onStep(-1)}
              aria-label="Row before"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              className="dt-btn !h-9 !px-2"
              disabled={at >= of}
              onClick={() => onStep(1)}
              aria-label="Next row"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
            {n(at)} of {n(of)}
          </div>
          <button type="button" className="dt-btn !h-9" onClick={onClose}>
            <X className="size-4" aria-hidden /> Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <h2 className="break-words text-[20px] font-semibold leading-tight">{title}</h2>
          {values[0] && values[0].full !== title ? (
            <p className="mt-1 break-words text-[13px] text-fg-3">
              {values[0].full.replace(title, '').trim()}
            </p>
          ) : null}
          <dl className="mt-5">
            {values.map((v, i) =>
              i === 0 || !labels[i] || v.control ? null : (
                <div
                  key={i}
                  className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 border-b border-border py-3 text-[13.5px]"
                >
                  <dt className="text-fg-3">{labels[i]}</dt>
                  <dd className="break-words font-medium">{v.full || '—'}</dd>
                </div>
              ),
            )}
          </dl>
        </div>
        {href ? (
          <div className="border-t border-border px-5 py-4">
            <a href={href} className="dt-btn on w-full">
              <ExternalLink className="size-4" aria-hidden /> Open full page
            </a>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

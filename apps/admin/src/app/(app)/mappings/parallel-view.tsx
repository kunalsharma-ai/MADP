'use client';

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Plus, Search, Sparkles } from 'lucide-react';
import { Badge, fmt } from '@/components/ui';
import { autoMap, isOpen, scoreTone, type WbAttribute, type WbItem } from './model';

interface Cell {
  linked: WbItem[];
  suggested: WbItem[];
}

/**
 * The parallel view: one row per common question, one column per panel. A filled cell shows the panel question that
 * is linked (or suggested); an empty cell has a Link button. Opening a row lines up the answer options across panels.
 */
export function ParallelView({
  items,
  attributes,
  panels,
  panelName,
  onOpen,
  onLink,
}: {
  items: WbItem[];
  attributes: WbAttribute[];
  panels: string[];
  panelName: (code: string) => string;
  /** Open one panel question in the side drawer. */
  onOpen: (item: WbItem, preset?: string) => void;
  /** Pick a panel question for an empty cell. */
  onLink: (attributeKey: string, panel: string) => void;
}) {
  const [gapsOnly, setGapsOnly] = useState(false);
  const [q, setQ] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);

  const rows = useMemo(() => {
    const byAttr = new Map<string, Map<string, Cell>>();
    const cell = (k: string, p: string) => {
      const m = byAttr.get(k) ?? new Map<string, Cell>();
      byAttr.set(k, m);
      const c = m.get(p) ?? { linked: [], suggested: [] };
      m.set(p, c);
      return c;
    };
    for (const i of items) {
      if (i.status === 'approved' && i.attributeKey) cell(i.attributeKey, i.panel).linked.push(i);
      else if (isOpen(i.status) && i.suggestions[0] && i.suggestions[0].score >= 40)
        cell(i.suggestions[0].key, i.panel).suggested.push(i);
    }
    const t = q.trim().toLowerCase();
    return attributes
      .filter((a) => !t || a.label.toLowerCase().includes(t) || a.key.includes(t))
      .map((a) => {
        const cells = byAttr.get(a.key) ?? new Map<string, Cell>();
        const covered = panels.filter((p) => cells.get(p)?.linked.length).length;
        const answers = [...cells.values()].flatMap((c) => c.linked).reduce((s, i) => s + i.answers, 0);
        return { a, cells, covered, answers };
      })
      .filter((r) => !gapsOnly || r.covered < panels.length)
      .sort((x, y) => y.covered - x.covered || y.answers - x.answers || x.a.label.localeCompare(y.a.label));
  }, [items, attributes, panels, q, gapsOnly]);

  const full = rows.filter((r) => r.covered === panels.length).length;

  return (
    <div className="rise rounded-2xl border border-border bg-surface shadow-soft">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-fg">Parallel view</h3>
          <p className="text-[12px] text-fg-3">
            Each row is one common question. {full} of {rows.length} are linked on every panel. Press a row to
            line up the answer options.
          </p>
        </div>
        <label className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a common question"
            className="w-56 rounded-xl border border-border bg-surface py-1.5 pr-2 pl-8 text-[13px]"
          />
        </label>
        <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-fg-2">
          <input
            type="checkbox"
            checked={gapsOnly}
            onChange={(e) => setGapsOnly(e.target.checked)}
            className="accent-[var(--v1)]"
          />
          Only rows with a gap
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-surface-2/60 text-left text-[11px] font-semibold tracking-wide text-fg-3 uppercase">
              <th className="w-[26%] px-4 py-2.5">Common question</th>
              {panels.map((p) => (
                <th key={p} className="px-3 py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: `var(--panel-${p}, var(--text-3))` }}
                      aria-hidden
                    />
                    {panelName(p)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, cells, covered }) => {
              const expanded = openRow === a.key;
              return (
                <Fragment key={a.key}>
                  <tr
                    className={`border-t border-border align-top transition hover:bg-surface-2/40 ${expanded ? 'bg-accent-soft/40' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setOpenRow(expanded ? null : a.key)}
                        className="flex items-start gap-1.5 text-left"
                        aria-expanded={expanded}
                      >
                        {expanded ? (
                          <ChevronDown className="mt-0.5 size-4 shrink-0 text-accent" />
                        ) : (
                          <ChevronRight className="mt-0.5 size-4 shrink-0 text-fg-3" />
                        )}
                        <span>
                          <span className="block font-semibold text-fg">{a.label}</span>
                          <span className="block font-mono text-[10.5px] text-fg-3">{a.key}</span>
                        </span>
                      </button>
                      <div className="mt-1.5 ml-5 flex gap-1">
                        {panels.map((p) => (
                          <span
                            key={p}
                            className="h-1.5 w-6 rounded-full"
                            style={{
                              background: cells.get(p)?.linked.length
                                ? `var(--panel-${p}, var(--v1))`
                                : 'var(--surface-2)',
                            }}
                            title={`${panelName(p)}: ${cells.get(p)?.linked.length ? 'linked' : 'not linked'}`}
                          />
                        ))}
                        <span className="ml-1 text-[10.5px] text-fg-3">
                          {covered}/{panels.length}
                        </span>
                      </div>
                    </td>
                    {panels.map((p) => {
                      const c = cells.get(p);
                      const any = c && (c.linked.length || c.suggested.length);
                      return (
                        <td key={p} className="px-3 py-3">
                          {any ? (
                            <div className="grid gap-1.5">
                              {c!.linked.map((i) => (
                                <CellItem key={i.id} item={i} onOpen={() => onOpen(i)} />
                              ))}
                              {c!.suggested.map((i) => (
                                <CellItem
                                  key={i.id}
                                  item={i}
                                  suggested={i.suggestions[0]!.score}
                                  onOpen={() => onOpen(i, a.key)}
                                />
                              ))}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onLink(a.key, p)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border px-2 py-3 text-[12.5px] font-semibold text-fg-3 transition hover:border-accent hover:bg-accent-soft hover:text-accent"
                            >
                              <Plus className="size-4" aria-hidden /> Link a {panelName(p)} question
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  {expanded ? (
                    <tr className="bg-accent-soft/20">
                      <td colSpan={panels.length + 1} className="px-4 pb-4">
                        <OptionGrid a={a} cells={cells} panels={panels} panelName={panelName} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={panels.length + 1} className="px-4 py-10 text-center text-fg-3">
                  No common question matches.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CellItem({ item, suggested, onOpen }: { item: WbItem; suggested?: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group w-full rounded-xl border px-2.5 py-2 text-left transition hover:-translate-y-px hover:shadow-md ${suggested ? 'border-dashed border-[var(--v2-soft)] bg-[#faf5ff]' : 'border-[#a7f3d0] bg-[#f0fdf4]'}`}
    >
      <span className="line-clamp-2 text-[12.5px] font-medium text-fg">
        {item.label ?? item.sourceQuestionId}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-1">
        {suggested ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-1.5 text-[10.5px] font-bold ring-1 ${scoreTone(suggested)}`}
          >
            <Sparkles className="size-3" aria-hidden /> {suggested}% · review
          </span>
        ) : (
          <Badge tone="teal">
            <Link2 className="size-3" aria-hidden /> Linked
          </Badge>
        )}
        <span className="font-mono text-[10px] text-fg-3">{item.sourceQuestionId}</span>
        <span className="text-[10.5px] text-fg-3">· {fmt(item.answers)} answers</span>
      </span>
    </button>
  );
}

/** The answer options lined up: one row per shared value, the option each panel uses for it. */
function OptionGrid({
  a,
  cells,
  panels,
  panelName,
}: {
  a: WbAttribute;
  cells: Map<string, Cell>;
  panels: string[];
  panelName: (code: string) => string;
}) {
  const grid = new Map<string, Record<string, { label: string; preview: boolean }[]>>();
  const put = (value: string, panel: string, label: string, preview: boolean) => {
    const row = grid.get(value) ?? {};
    (row[panel] ??= []).push({ label, preview });
    grid.set(value, row);
  };
  for (const p of panels) {
    const c = cells.get(p);
    if (!c) continue;
    for (const i of c.linked) {
      const labels = new Map(i.options.map((o) => [o.value, o.label]));
      for (const [src, v] of Object.entries(i.valueMap ?? {})) put(v, p, labels.get(src) ?? src, false);
    }
    // Suggested questions are shown as they would line up, lighter, until someone approves them.
    for (const i of c.suggested) {
      const { map } = autoMap(i.options, a.knownValues);
      for (const o of i.options) if (map[o.value]) put(map[o.value]!, p, o.label, true);
    }
  }
  const values = [...grid.keys()].sort((x, y) => {
    const fx = panels.filter((p) => grid.get(x)?.[p]).length;
    const fy = panels.filter((p) => grid.get(y)?.[p]).length;
    return fy - fx || x.localeCompare(y);
  });
  if (!values.length)
    return (
      <p className="py-3 text-[12.5px] text-fg-3">
        No answer options are matched yet for this common question.
      </p>
    );
  return (
    <div className="pop-in mt-1 overflow-hidden rounded-xl border border-border bg-surface">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="bg-surface-2/60 text-left text-[10.5px] font-semibold tracking-wide text-fg-3 uppercase">
            <th className="px-3 py-2">Shared value</th>
            {panels.map((p) => (
              <th key={p} className="px-3 py-2">
                {panelName(p)} option
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {values.map((v) => {
            const row = grid.get(v)!;
            const gaps = panels.filter((p) => cells.get(p) && !row[p]).length;
            return (
              <tr key={v} className="border-t border-border">
                <td className="px-3 py-1.5 font-mono text-fg">
                  {v}
                  {gaps ? (
                    <span
                      className="ml-1.5 inline-block size-1.5 rounded-full bg-[#f59e0b]"
                      title="Missing on a panel that has this question"
                    />
                  ) : null}
                </td>
                {panels.map((p) => (
                  <td key={p} className="px-3 py-1.5">
                    {row[p]?.length ? (
                      row[p]!.map((o, n) => (
                        <span
                          key={n}
                          className={`mr-1 mb-0.5 inline-block rounded-md px-1.5 py-0.5 ${o.preview ? 'border border-dashed border-[var(--v2-soft)] text-fg-2' : 'bg-[#ecfdf5] text-[#065f46]'}`}
                        >
                          {o.label}
                        </span>
                      ))
                    ) : (
                      <span className="text-fg-3">—</span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-1.5 text-[10.5px] text-fg-3">
        Green: linked. Dashed: how a suggested question would line up once approved. Amber dot: a panel has
        the question but no option for this value.
      </p>
    </div>
  );
}

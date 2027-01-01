'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitMerge,
  Pencil,
  PlayCircle,
  Rocket,
  UploadCloud,
  X,
} from 'lucide-react';
import { NETWORK_FILE_COLUMNS, type NetworkFileKind, type NetworkUploadResult } from '@madp/contracts';
import { btn, input } from '@/components/ui';
import { RequestDownloadButton } from '@/components/download-request';
import { unwrap } from '@/lib/result';
import { Confetti } from '../mappings/confetti';
import { uploadAction } from './actions';
import { parseCsvText, toCsv, type Network } from './model';

const KINDS: { key: NetworkFileKind; label: string; icon: string; hint: string }[] = [
  {
    key: 'questions',
    label: 'Questions',
    icon: '❓',
    hint: 'Send these first, so answers have a question to belong to',
  },
  { key: 'members', label: 'Members', icon: '👥', hint: 'One row per member' },
  { key: 'answers', label: 'Answers', icon: '✍️', hint: 'One row per member and question' },
];
const norm = (h: string) => h.toLowerCase().replace(/[\s_-]+/g, '');

/** The same name matching the API does, plus the choices saved at the last import. */
function guess(kind: NetworkFileKind, header: string[], saved?: Record<string, string | null>) {
  const cols = NETWORK_FILE_COLUMNS[kind];
  return Object.fromEntries(
    header.map((h) => {
      if (saved && h in saved) return [h, saved[h] ?? null];
      const n = norm(h);
      const hit = cols.find((c) => norm(c.field) === n || c.aliases.some((a) => norm(a) === n));
      return [h, hit?.field ?? null];
    }),
  ) as Record<string, string | null>;
}

function readFile(f: File, onProgress: (p: number) => void) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader();
    r.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsArrayBuffer(f);
  });
}
function b64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Pick a kind, drop a file, match columns, check (dry run), fix, import. Nothing is saved before Import. */
export function Uploader({ n }: { n: Network }) {
  const [kind, setKind] = useState<NetworkFileKind>(n.inbox.questions ? 'members' : 'questions');
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [reason, setReason] = useState('');
  const [report, setReport] = useState<NetworkUploadResult | null>(null);
  const [progress, setProgress] = useState<{ phase: 'reading' | 'sending' | 'done'; p: number } | null>(null);
  const [fixing, setFixing] = useState(false);
  const [fire, setFire] = useState(0);
  const [done, setDone] = useState<NetworkUploadResult | null>(null);
  const [drag, setDrag] = useState(false);
  const [edited, setEdited] = useState(false);
  const [pending, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const isCsv = !!file && !/\.xlsx$/i.test(file.name);
  const cols = NETWORK_FILE_COLUMNS[kind];
  const header = table?.[0] ?? [];
  const missing = cols.filter((c) => c.required && !Object.values(mapping).includes(c.field));

  const reset = () => {
    setFile(null);
    setTable(null);
    setMapping({});
    setReport(null);
    setProgress(null);
    setFixing(false);
    setEdited(false);
  };

  const take = async (f: File) => {
    reset();
    setDone(null);
    if (f.size > 24 * 1024 * 1024) return void toast.error('Files up to 24 MB; split larger ones');
    if (!/\.(csv|xlsx)$/i.test(f.name)) return void toast.error('Use a .csv or .xlsx file');
    setFile(f);
    setProgress({ phase: 'reading', p: 0 });
    const buf = await readFile(f, (p) => setProgress({ phase: 'reading', p }));
    setProgress({ phase: 'done', p: 1 });
    if (!/\.xlsx$/i.test(f.name)) {
      const t = parseCsvText(new TextDecoder().decode(buf));
      setTable(t);
      setMapping(guess(kind, t[0] ?? [], n.savedMapping[kind]));
    }
  };

  const send = (dryRun: boolean, override?: string[][]) =>
    start(async () => {
      if (!file) return;
      try {
        setProgress({ phase: 'sending', p: 0.5 });
        const data = override
          ? b64(new TextEncoder().encode(toCsv(override)).buffer as ArrayBuffer)
          : b64(await file.arrayBuffer());
        const r = await unwrap(
          uploadAction(n.panel, {
            kind,
            format: isCsv || override ? 'csv' : 'xlsx',
            file: data,
            dryRun,
            reason,
            ...(isCsv ? { mapping } : {}),
          }),
        );
        setProgress({ phase: 'done', p: 1 });
        if (!isCsv) setMapping(Object.fromEntries(r.columns.map((c) => [c.column, c.field])));
        if (dryRun) setReport(r);
        else {
          setDone(r);
          setFire((x) => x + 1);
          reset();
        }
      } catch (e) {
        setProgress(null);
        toast.error((e as Error).message);
      }
    });

  const failedRows = useMemo(() => {
    if (!report || !table) return [];
    const bad = new Set(report.problems.map((p) => p.row));
    return table.filter((_, i) => bad.has(i + 1));
  }, [report, table]);

  return (
    <div className="space-y-4">
      <Confetti fire={fire} />
      {done ? (
        <div className="pop-in flex flex-wrap items-center gap-4 rounded-3xl border border-[#a7f3d0] bg-gradient-to-r from-[#ecfdf5] to-surface p-4">
          <span className="float-icon grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-[#34d399] to-[#059669] text-white shadow-lg">
            <Rocket className="size-7" aria-hidden />
          </span>
          <div className="flex-1">
            <p className="text-lg font-bold text-[#065f46]">
              {done.accepted.toLocaleString()} {done.kind} saved!
            </p>
            <p className="text-[12.5px] text-[#047857]">
              {done.rows.toLocaleString()} rows read, 0 problems. The next sync brings them into MADP, with
              duplicate matching, consent and segments as for every panel.
            </p>
          </div>
          {done.kind === 'questions' ? (
            <Link className={btn.primary} href="/mappings">
              <GitMerge className="size-4" aria-hidden /> Map the new questions
            </Link>
          ) : null}
          <button className={btn.ghost} onClick={() => setDone(null)} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      {/* 1. What the file holds */}
      <div className="grid gap-2 sm:grid-cols-3">
        {KINDS.map((k) => (
          <button
            key={k.key}
            onClick={() => {
              setKind(k.key);
              if (table) setMapping(guess(k.key, header, n.savedMapping[k.key]));
              setReport(null);
            }}
            className={`rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${kind === k.key ? 'border-accent bg-accent/5 ring-2 ring-accent/30' : 'border-border'}`}
          >
            <span className="text-xl" aria-hidden>
              {k.icon}
            </span>
            <span className="block text-[13.5px] font-semibold text-fg">{k.label}</span>
            <span className="block text-[11px] text-fg-3">{k.hint}</span>
          </button>
        ))}
      </div>

      {/* 2. Drop the file */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void take(f);
        }}
        onClick={() => picker.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && picker.current?.click()}
        className={`grid cursor-pointer place-items-center rounded-3xl border-2 border-dashed p-6 text-center transition ${drag ? 'scale-[1.01] border-accent bg-accent/10' : 'border-border hover:border-accent/50 hover:bg-surface-2/50'}`}
      >
        <input
          ref={picker}
          type="file"
          accept=".csv,.xlsx,text/csv"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && void take(e.target.files[0])}
        />
        <span className="float-icon grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-[#38bdf8] to-[var(--v1)] text-white shadow-lg">
          <UploadCloud className="size-7" aria-hidden />
        </span>
        <p className="mt-2 text-[14px] font-semibold text-fg">
          {file ? file.name : 'Drop a CSV or Excel file here'}
        </p>
        <p className="text-[12px] text-fg-3">
          {file
            ? `${(file.size / 1024).toFixed(0)} KB`
            : 'or click to pick one · up to 24 MB · first sheet only'}
        </p>
        {progress ? (
          <div className="mt-3 h-2 w-64 overflow-hidden rounded-full bg-surface-2">
            <span
              className={`block h-2 rounded-full bg-gradient-to-r from-[#38bdf8] to-[var(--v1)] transition-all ${progress.phase === 'sending' ? 'animate-pulse' : ''}`}
              style={{ width: `${Math.round(progress.p * 100)}%` }}
            />
          </div>
        ) : null}
        {progress ? (
          <p className="mt-1 text-[11px] text-fg-3">
            {progress.phase === 'reading'
              ? 'Reading…'
              : progress.phase === 'sending'
                ? 'Checking with MADP…'
                : 'Ready'}
          </p>
        ) : null}
        <RequestDownloadButton
          className="mt-2 inline-flex items-center gap-1 text-[12px] text-accent underline"
          payload={{ target: 'network-template', kind }}
          title={`Sample ${kind} file (CSV)`}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden /> Download a sample {kind} file
        </RequestDownloadButton>
      </div>

      {/* 3. Match the columns (CSV: in the browser; Excel: after the check) */}
      {file && header.length ? (
        <div className="rounded-2xl border border-border p-3">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-fg">
            Match the columns
            {n.savedMapping[kind] ? (
              <span className="rounded-full bg-[#ede9fe] px-2 text-[11px] font-medium text-[var(--v2-ink)]">
                remembered from last time
              </span>
            ) : null}
          </p>
          {missing.length ? (
            <p className="mb-2 flex items-center gap-1.5 rounded-xl bg-[#fff1f2] px-2.5 py-1.5 text-[12px] text-[#be123c]">
              <AlertTriangle className="size-3.5" aria-hidden /> Still needed:{' '}
              {missing.map((m) => m.help).join(', ')}
            </p>
          ) : (
            <p className="mb-2 flex items-center gap-1.5 text-[12px] text-[#047857]">
              <CheckCircle2 className="size-3.5" aria-hidden /> All required columns found
            </p>
          )}
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {[...header]
              .sort(
                (a, b) =>
                  Number(!!cols.find((c) => c.field === mapping[b])?.required) -
                  Number(!!cols.find((c) => c.field === mapping[a])?.required),
              )
              .map((h) => {
                const f = cols.find((c) => c.field === mapping[h]);
                return (
                  <label
                    key={h}
                    className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-[12px] ${f ? (f.required ? 'border-[var(--v1-pale)] bg-[var(--p1)]' : 'border-[#a7f3d0] bg-[#ecfdf5]') : 'border-border'}`}
                  >
                    <span className="min-w-0 flex-1 truncate font-mono" title={h}>
                      {h}
                    </span>
                    <span aria-hidden>→</span>
                    <select
                      value={mapping[h] ?? ''}
                      onChange={(e) => {
                        setMapping({ ...mapping, [h]: e.target.value || null });
                        setReport(null);
                      }}
                      className="max-w-[9rem] rounded-lg border border-border bg-surface px-1 py-0.5"
                      aria-label={`Field for ${h}`}
                    >
                      <option value="">Ignore</option>
                      {cols.map((c) => (
                        <option key={c.field} value={c.field}>
                          {c.required ? '★ ' : ''}
                          {c.help}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
          </div>
        </div>
      ) : null}

      {/* 4. Check (dry run) */}
      {file ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[16rem] flex-1 text-[12.5px]">
            Why are you sending this? (kept in the audit log)
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={5}
              maxLength={500}
              placeholder="e.g. Weekly members file from the partner"
            />
          </label>
          <button
            className={btn.secondary}
            disabled={pending || reason.trim().length < 5 || (isCsv && missing.length > 0)}
            onClick={() => send(true)}
          >
            <PlayCircle className="size-4" aria-hidden /> Check the file (dry run)
          </button>
          <button
            className={btn.primary}
            disabled={pending || !report || report.problems.length > 0 || report.accepted === 0}
            onClick={() => send(false, edited && table ? table : undefined)}
            title={report?.problems.length ? 'Fix every row first' : undefined}
          >
            <Rocket className="size-4" aria-hidden /> Import{' '}
            {report && !report.problems.length ? `${report.accepted.toLocaleString()} rows` : ''}
          </button>
        </div>
      ) : null}

      {report ? (
        <div className="pop-in space-y-3 rounded-2xl border border-border p-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface-2 p-2">
              <p className="text-xl font-bold text-fg">{report.rows.toLocaleString()}</p>
              <p className="text-[11px] text-fg-3">rows read</p>
            </div>
            <div className="rounded-xl bg-[#ecfdf5] p-2">
              <p className="text-xl font-bold text-[#047857]">{report.accepted.toLocaleString()}</p>
              <p className="text-[11px] text-[#047857]">ready</p>
            </div>
            <div className={`rounded-xl p-2 ${report.problems.length ? 'bg-[#fff1f2]' : 'bg-surface-2'}`}>
              <p className={`text-xl font-bold ${report.problems.length ? 'text-[#be123c]' : 'text-fg'}`}>
                {report.problems.length}
                {report.problems.length >= 50 ? '+' : ''}
              </p>
              <p className="text-[11px] text-fg-3">with problems</p>
            </div>
          </div>
          <p className="text-[12px] text-fg-2">
            {report.problems.length
              ? 'Nothing is saved while any row has a problem. Fix them below or in your file, then check again.'
              : 'Every row is fine. Nothing is saved until you press Import.'}
          </p>
          {/* First 10 rows: values from your own file, verdict from MADP. */}
          <div className="dt-wrap">
            <table className="dt dt-mini">
              <thead>
                <tr className="text-left text-fg-3">
                  <th className="px-1.5 py-1 font-medium">Row</th>
                  {table
                    ? header.map((h) => (
                        <th key={h} className="px-1.5 py-1 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))
                    : null}
                  <th className="px-1.5 py-1 font-medium">Check</th>
                </tr>
              </thead>
              <tbody>
                {report.preview.map((r) => (
                  <tr key={r.row} className={`border-t border-border ${r.ok ? '' : 'bg-[#fff1f2]'}`}>
                    <td className="px-1.5 py-1 font-mono">{r.row}</td>
                    {table
                      ? table[r.row - 1]?.map((v, j) => (
                          <td key={j} className="max-w-[10rem] truncate px-1.5 py-1">
                            {v}
                          </td>
                        ))
                      : null}
                    <td className="px-1.5 py-1">
                      {r.ok ? (
                        <CheckCircle2 className="size-3.5 text-[#059669]" aria-label="ok" />
                      ) : (
                        <span className="text-[#be123c]">{r.message}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.problems.length ? (
            <div className="space-y-2">
              <ul className="max-h-40 space-y-0.5 overflow-y-auto text-[12px] text-[#be123c]">
                {report.problems.slice(0, 20).map((p) => (
                  <li key={p.row}>
                    Row {p.row}: {p.message}
                  </li>
                ))}
              </ul>
              {table ? (
                <div className="flex flex-wrap gap-2">
                  <RequestDownloadButton
                    title={`Failed ${kind} rows (CSV)`}
                    payload={() => ({
                      target: 'text',
                      screen: 'network_rows',
                      title: `Failed ${kind} rows`,
                      name: `failed-rows-${kind}.csv`,
                      content: toCsv([header, ...failedRows]),
                      rows: failedRows.length,
                    })}
                  >
                    <Download className="size-4" aria-hidden /> Download failed rows
                  </RequestDownloadButton>
                  <button className={btn.secondary} onClick={() => setFixing(!fixing)}>
                    <Pencil className="size-4" aria-hidden /> Fix them here
                  </button>
                </div>
              ) : null}
              {fixing && table ? (
                <FixRows
                  header={header}
                  table={table}
                  rows={report.problems.map((p) => p.row).filter((r) => r > 1)}
                  messages={Object.fromEntries(report.problems.map((p) => [p.row, p.message]))}
                  onApply={(t) => {
                    setTable(t);
                    setEdited(true);
                    setFixing(false);
                    send(true, t);
                  }}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Edit the rows with problems in place, then check again. Only works on CSV files, in your browser. */
function FixRows({
  header,
  table,
  rows,
  messages,
  onApply,
}: {
  header: string[];
  table: string[][];
  rows: number[];
  messages: Record<number, string>;
  onApply: (t: string[][]) => void;
}) {
  const [draft, setDraft] = useState(() => table.map((r) => [...r]));
  return (
    <div className="pop-in rounded-2xl border border-[#fde68a] bg-[#fffbeb]/60 p-2">
      <div className="max-h-72 space-y-2 overflow-y-auto">
        {rows.slice(0, 20).map((r) => (
          <div key={r} className="rounded-xl bg-surface p-2">
            <p className="mb-1 text-[11.5px] font-semibold text-[#b45309]">
              Row {r}: {messages[r]}
            </p>
            <div className="grid gap-1 sm:grid-cols-3">
              {header.map((h, j) => (
                <label key={h} className="text-[11px] text-fg-3">
                  {h}
                  <input
                    className="w-full rounded-lg border border-border bg-surface px-1.5 py-0.5 text-[12px] text-fg"
                    value={draft[r - 1]?.[j] ?? ''}
                    onChange={(e) =>
                      setDraft((d) => {
                        const x = d.map((row) => [...row]);
                        x[r - 1]![j] = e.target.value;
                        return x;
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button className={`${btn.primary} mt-2`} onClick={() => onApply(draft)}>
        <PlayCircle className="size-4" aria-hidden /> Check again
      </button>
    </div>
  );
}

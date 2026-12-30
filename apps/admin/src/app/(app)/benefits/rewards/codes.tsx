'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { readBenefitCodes, type BenefitAdminReward, type BenefitCodeRow } from '@madp/contracts';
import { addBenefitCodesAction, benefitCodesAction, dropBenefitCodesAction } from '@/app/benefit-actions';
import { parseFileAction } from '@/app/file-actions';
import { DownloadMenu, toBase64 } from '@/components/files';
import { SmallModal } from '@/components/small-modal';
import { Badge, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { Drop, Field, useDo, type Can } from '../lib';

const AT_ONCE = 500;
const LABEL = {
  available: 'Available',
  reserved: 'Reserved',
  issued: 'Issued',
  redeemed: 'Used at the shop',
  expired: 'Expired',
  cancelled: 'Cancelled',
} as const;
const TONE = {
  available: 'teal',
  reserved: 'warn',
  issued: 'accent',
  redeemed: 'accent',
  expired: 'neutral',
  cancelled: 'neutral',
} as const;
/** A file as text: a sheet becomes lines of code, PIN and last day. */
async function textOf(f: File): Promise<string> {
  if (!/\.xlsx$/i.test(f.name)) return f.text();
  const r = await parseFileAction(f.name, 'table', toBase64(new Uint8Array(await f.arrayBuffer())));
  if (!r.ok) throw new Error(r.error);
  const rows = r.data.kind === 'table' ? (r.data.sheets[0]?.rows ?? []) : [];
  return rows
    .map((c) => [c[0] ?? '', c[1] ?? '', (c[2] ?? '').slice(0, 10)].map((x) => x.trim()).join(','))
    .join('\n');
}
type Read = ReturnType<typeof readBenefitCodes>;
type Check = { added: number; twice: number; old: number };

/** The codes of one voucher: put up a list, look at the check first, take codes out again. */
export function Codes({
  reward,
  can,
  onClose,
}: {
  reward: BenefitAdminReward;
  can: Can;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [batch, setBatch] = useState(() => `Added ${new Date().toISOString().slice(0, 10)}`);
  const [read, setRead] = useState<(Read & { check: Check }) | null>(null);
  const [rows, setRows] = useState<{ items: BenefitCodeRow[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const { pending, run } = useDo();
  const load = useCallback(
    async (p: number) => {
      const r = await benefitCodesAction(reward.rewardId, p);
      if (r.ok) setRows(r.data);
      else toast.error(r.error);
    },
    [reward.rewardId],
  );
  useEffect(() => void load(page), [load, page]);

  /** All of them in parts: only looked at, or added. */
  const send = async (codes: Read['codes'], dry: boolean): Promise<Check | null> => {
    const sum: Check = { added: 0, twice: 0, old: 0 };
    for (let i = 0; i < codes.length; i += AT_ONCE) {
      const r = await addBenefitCodesAction(reward.rewardId, codes.slice(i, i + AT_ONCE), batch.trim(), dry);
      if (!r.ok) {
        toast.error(sum.added && !dry ? `${sum.added} codes are in. Then: ${r.error}` : r.error);
        return null;
      }
      for (const k of ['added', 'twice', 'old'] as const) sum[k] += r.data[k];
    }
    return sum;
  };
  const look = async () => {
    setBusy(true);
    try {
      const r = readBenefitCodes(files[0] ? await textOf(files[0]) : text);
      if (!r.codes.length) {
        toast.error(
          r.wrong.length ? `Line ${r.wrong[0]!.line}: ${r.wrong[0]!.why}` : 'There are no codes in it',
        );
        return;
      }
      const check = await send(r.codes, true);
      if (check) setRead({ ...r, check });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The file could not be read');
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    setBusy(true);
    try {
      const done = await send(read!.codes, false);
      if (!done) return;
      toast.success(`${fmt(done.added)} codes added`);
      setRead(null);
      setText('');
      setFiles([]);
      setPage(1);
      await load(1);
    } finally {
      setBusy(false);
    }
  };
  const batches = [
    ...new Set(rows?.items.filter((c) => c.state === 'available' && c.batch).map((c) => c.batch)),
  ];
  return (
    <SmallModal wide title={`Codes of ${reward.title}`} onClose={onClose}>
      {can.create || can.edit ? (
        read ? (
          <div className="rounded-2xl border border-border bg-surface-2 p-4 text-[13.5px]">
            <p>
              <strong className="num text-[20px] text-accent">{fmt(read.check.added)}</strong> new codes can
              be added.
            </p>
            <ul className="mt-1 list-disc pl-5 text-fg-2">
              {read.check.twice ? (
                <li>{fmt(read.check.twice)} are there already or twice in the list</li>
              ) : null}
              {read.check.old ? <li>{fmt(read.check.old)} have run out already</li> : null}
              {read.wrong.slice(0, 5).map((w) => (
                <li key={w.line}>
                  Line {w.line}: {w.why}
                </li>
              ))}
              {read.wrong.length > 5 ? <li>{read.wrong.length - 5} more lines can’t be read</li> : null}
            </ul>
            <div className="mt-3 flex gap-2">
              <button type="button" className={btn.secondary} onClick={() => setRead(null)}>
                Back
              </button>
              <button
                type="button"
                className={btn.primary}
                disabled={busy || !read.check.added}
                onClick={add}
              >
                Add {fmt(read.check.added)} codes
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Drop
              label="Drop an Excel or CSV file here, or press to choose"
              hint="One code in each row: code, PIN, last day (2027-03-31)"
              accept=".xlsx,.csv,.txt,text/csv,text/plain"
              files={files}
              onFiles={setFiles}
            />
            <Field
              label="Name of this list"
              hint="So you find them again, for example the supplier and month"
            >
              <input
                className={input}
                maxLength={80}
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
              />
            </Field>
            {files.length ? null : (
              <Field label="Or paste them" wide>
                <textarea
                  className={`${input} font-mono`}
                  rows={4}
                  placeholder={'ABCD-1234-EFGH, 5678, 2027-03-31'}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </Field>
            )}
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="button"
                className={btn.primary}
                disabled={busy || (!files.length && !text.trim())}
                onClick={look}
              >
                {busy ? 'Checking…' : 'Check the list'}
              </button>
              {files.length ? (
                <button type="button" className={btn.secondary} onClick={() => setFiles([])}>
                  Another file
                </button>
              ) : null}
            </div>
          </div>
        )
      ) : null}
      <dl className="mt-5 grid grid-cols-3 gap-2 text-center text-[12px] sm:grid-cols-7">
        {(
          [
            ['Available', reward.stockNow.left ?? 0],
            ['Reserved', reward.stockNow.reserved],
            ['Issued', reward.stockNow.issued],
            ['Viewed', reward.stockNow.viewed],
            ['Used at the shop', reward.stockNow.confirmed],
            ['Expired', reward.stockNow.expired],
            ['Cancelled', reward.stockNow.cancelled],
          ] as const
        ).map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse rounded-xl bg-surface-2 px-2 py-2.5">
            <dt className="text-fg-3">{label}</dt>
            <dd className="num text-[20px] font-extrabold">{fmt(n)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-1 mt-6 flex flex-wrap items-center gap-2 text-[14px] font-bold">
        In the list <span className="num font-normal text-fg-3">{fmt(rows?.total)}</span>
        <span className="ml-auto">
          <DownloadMenu
            screen="benefit_stats"
            title={`Codes of ${reward.title}`}
            subtitle="Only the last four characters of a code are shown"
            columns={[
              { key: 'code', label: 'Code ends with' },
              { key: 'state', label: 'State' },
              { key: 'ref', label: 'Reference' },
              { key: 'lastDay', label: 'Last day' },
              { key: 'batch', label: 'List' },
              { key: 'addedAt', label: 'Added', type: 'date' },
            ]}
            rows={[]}
            load={async () => {
              const all: BenefitCodeRow[] = [];
              for (let p = 1; p <= 200; p++) {
                const r = await benefitCodesAction(reward.rewardId, p);
                if (!r.ok) return r;
                all.push(...r.data.items);
                if (all.length >= r.data.total || !r.data.items.length) break;
              }
              return {
                ok: true,
                data: all.map((c) => ({
                  code: c.end,
                  state: LABEL[c.state],
                  ref: c.ref,
                  lastDay: c.expiresOn,
                  batch: c.batch,
                  addedAt: c.addedAt,
                })),
              };
            }}
          />
        </span>
      </h3>
      <p className="mb-2 text-[12.5px] text-fg-3">
        Codes are kept sealed: only their last four characters are shown, also to you.
      </p>
      {rows?.items.length ? (
        <>
          <Table head={['Code', 'PIN', 'Last day', 'List', 'Added', 'State', '']}>
            {rows.items.map((c) => (
              <tr key={c.codeId}>
                <td className="px-5 py-2 font-mono">{c.end}</td>
                <td className="px-5 py-2">{c.hasPin ? 'Yes' : '—'}</td>
                <td className="px-5 py-2">{c.expiresOn ?? '—'}</td>
                <td className="px-5 py-2">{c.batch || '—'}</td>
                <td className="px-5 py-2">{fmtDate(c.addedAt)}</td>
                <td className="px-5 py-2">
                  <Badge tone={TONE[c.state]}>{LABEL[c.state]}</Badge>
                  {c.ref ? <span className="block font-mono text-[11.5px] text-fg-3">{c.ref}</span> : null}
                </td>
                <td className="px-5 py-2 text-right">
                  {can.delete && c.state === 'available' ? (
                    <button
                      type="button"
                      className={btn.ghost}
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => dropBenefitCodesAction(reward.rewardId, { codeId: c.codeId }),
                          'Removed',
                          () => void load(page),
                        )
                      }
                    >
                      Remove<span className="sr-only"> code {c.end}</span>
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {can.delete
              ? batches.map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={btn.secondary}
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => dropBenefitCodesAction(reward.rewardId, { batch: b }),
                        (r) => toast.success(`${fmt(r.removed)} unused codes removed`),
                        () => void load(page),
                      )
                    }
                  >
                    Remove all unused codes of “{b}”
                  </button>
                ))
              : null}
            {rows.total > 50 ? (
              <span className="ml-auto flex gap-2">
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Newer
                </button>
                <button
                  type="button"
                  className={btn.secondary}
                  disabled={page * 50 >= rows.total}
                  onClick={() => setPage(page + 1)}
                >
                  Older
                </button>
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <p className="py-4 text-[13px] text-fg-3">{rows ? 'No codes yet.' : 'Loading…'}</p>
      )}
    </SmallModal>
  );
}

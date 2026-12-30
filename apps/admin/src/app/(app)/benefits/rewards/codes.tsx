'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { readBenefitCodes, type BenefitAdminReward, type BenefitCodeRow } from '@madp/contracts';
import { addBenefitCodesAction, benefitCodesAction, dropBenefitCodesAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { Badge, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { Drop, Field, useDo, type Can } from '../lib';

const AT_ONCE = 500;
const LABEL = { free: 'Free', given: 'Given', removed: 'Removed', expired: 'Ran out' } as const;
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
      const r = readBenefitCodes(files[0] ? await files[0].text() : text);
      if (!r.codes.length) {
        toast.error(
          r.wrong.length ? `Line ${r.wrong[0]!.line}: ${r.wrong[0]!.why}` : 'There are no codes in it',
        );
        return;
      }
      const check = await send(r.codes, true);
      if (check) setRead({ ...r, check });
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
  const batches = [...new Set(rows?.items.filter((c) => c.state === 'free' && c.batch).map((c) => c.batch))];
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
              label="Drop a CSV file here, or press to choose"
              hint="One code in each line: code, PIN, last day (2027-03-31)"
              accept=".csv,.txt,text/csv,text/plain"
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
      <h3 className="mb-1 mt-6 text-[14px] font-bold">
        In the list <span className="num font-normal text-fg-3">{fmt(rows?.total)}</span>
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
                  <Badge tone={c.state === 'free' ? 'teal' : c.state === 'given' ? 'accent' : 'neutral'}>
                    {LABEL[c.state]}
                  </Badge>
                </td>
                <td className="px-5 py-2 text-right">
                  {can.delete && c.state === 'free' ? (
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
                        (r) => toast.success(`${fmt(r.removed)} free codes removed`),
                        () => void load(page),
                      )
                    }
                  >
                    Remove all free codes of “{b}”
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

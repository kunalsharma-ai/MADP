'use client';

import { useState } from 'react';
import {
  BENEFIT_CHECK_LABELS,
  BENEFIT_ORDER_LABELS,
  worthText,
  type BenefitAdminOrder,
} from '@madp/contracts';
import { allBenefitOrdersAction, decideBenefitAction } from '@/app/benefit-actions';
import { DownloadMenu } from '@/components/files';
import { SmallModal } from '@/components/small-modal';
import { btn, fmt, input } from '@/components/ui';
import { Field, useDo } from '../lib';

export function Decide({ order: o }: { order: BenefitAdminOrder }) {
  const [open, setOpen] = useState<'deliver' | 'refuse' | null>(null);
  const [note, setNote] = useState('');
  const [code, setCode] = useState('');
  const { pending, run } = useDo();
  const manual = o.delivery === 'manual';
  const ready = open === 'refuse' ? note.trim().length >= 3 : !manual || !!code.trim() || !!note.trim();
  return (
    <span className="flex justify-end gap-1.5">
      <button type="button" className={btn.secondary} onClick={() => setOpen('refuse')}>
        No<span className="sr-only"> to {o.ref}</span>
      </button>
      <button type="button" className={btn.primary} onClick={() => setOpen('deliver')}>
        {manual ? 'Deliver' : 'Yes'}
        <span className="sr-only"> {o.ref}</span>
      </button>
      {open ? (
        <SmallModal
          title={open === 'refuse' ? `Say no to ${o.title}?` : `Give ${o.title}?`}
          onClose={() => setOpen(null)}
        >
          <div className="grid gap-3.5 text-left">
            <p className="text-[13.5px] text-fg-2">
              {o.name}, {o.ref}.{' '}
              {o.checks.length
                ? `Why it waits: ${o.checks.map((c) => BENEFIT_CHECK_LABELS[c]).join(', ')}.`
                : ''}{' '}
              {open === 'refuse'
                ? o.points
                  ? `${fmt(o.points)} points go back to the wallet at once.`
                  : 'The piece goes back into the stock.'
                : 'The person gets a notification and finds it under My Rewards.'}
            </p>
            {open === 'deliver' && manual ? (
              <Field label="Code, or the words to hand over" hint="Only this person can see it">
                <input
                  className={input}
                  maxLength={200}
                  autoComplete="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            ) : null}
            <Field
              label={open === 'refuse' ? 'Why' : 'A word to the person'}
              must={open === 'refuse'}
              optional={open !== 'refuse'}
              hint="The person reads this"
            >
              <input
                className={input}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setOpen(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={pending || !ready}
              onClick={() =>
                run(
                  () =>
                    decideBenefitAction(o.orderId, {
                      decision: open,
                      note: note.trim(),
                      ...(open === 'deliver' && manual && code.trim() ? { code: code.trim() } : {}),
                    }),
                  open === 'refuse' ? 'Refused, and given back' : 'Delivered',
                  () => setOpen(null),
                )
              }
            >
              {open === 'refuse' ? 'Say no' : 'Give it'}
            </button>
          </div>
        </SmallModal>
      ) : null}
    </span>
  );
}

export function DownloadOrders({ search, shown }: { search: string; shown: number }) {
  return (
    <DownloadMenu
      screen="benefit_orders"
      title="Rewards & Benefits requests"
      subtitle={search ? `Filter: ${search.replaceAll('&', ', ')}` : `All ${fmt(shown)}`}
      columns={[
        { key: 'ref', label: 'Reference' },
        { key: 'name', label: 'Person' },
        { key: 'who', label: 'Who' },
        { key: 'country', label: 'Country' },
        { key: 'title', label: 'Reward' },
        { key: 'brand', label: 'Brand' },
        { key: 'worth', label: 'Worth' },
        { key: 'source', label: 'Got by' },
        { key: 'points', label: 'Points', type: 'number' },
        { key: 'state', label: 'State' },
        { key: 'at', label: 'When', type: 'date' },
        { key: 'viewed', label: 'Viewed', type: 'date' },
        { key: 'copied', label: 'Copied', type: 'date' },
        { key: 'used', label: 'Marked as used', type: 'date' },
        { key: 'confirmed', label: 'Used at the shop', type: 'date' },
        { key: 'until', label: 'Can be used until', type: 'date' },
        { key: 'note', label: 'Note' },
      ]}
      rows={[]}
      load={async () => {
        const r = await allBenefitOrdersAction(search);
        return r.ok
          ? {
              ok: true,
              data: r.data.map((o) => ({
                ref: o.ref,
                name: o.name,
                who: o.member ? 'Panel member' : 'Other user',
                country: o.country,
                title: o.title,
                brand: o.brandName,
                worth: worthText(o.worth),
                source: o.source,
                points: o.points,
                state: BENEFIT_ORDER_LABELS[o.state],
                at: o.at,
                viewed: o.events.viewedAt,
                copied: o.events.copiedAt,
                used: o.events.usedAt,
                confirmed: o.events.confirmedAt,
                until: o.until,
                note: o.note,
              })),
            }
          : r;
      }}
    />
  );
}

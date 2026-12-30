'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { BenefitAdminOrder } from '@madp/contracts';
import { answerBenefitAction, confirmBenefitsAction } from '@/app/benefit-actions';
import { UploadButton } from '@/components/files';
import { SmallModal } from '@/components/small-modal';
import { btn, fmt, fmtDate, input } from '@/components/ui';
import { Field, FormEnd, useDo } from '../lib';

const refsIn = (text: string) => [
  ...new Set(text.toUpperCase().match(/\bRB-[2-9A-Z]{4}-[2-9A-Z]{4}\b/g) ?? []),
];
const AT_ONCE = 1000;

/** "Used at the shop" comes only from the shop or the partner: their list of references. */
export function ConfirmUsed() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const { pending, run } = useDo();
  const refs = refsIn(text);
  return (
    <>
      <button type="button" className={btn.secondary} onClick={() => setOpen(true)}>
        Add what shops confirmed
      </button>
      {open ? (
        <SmallModal title="Used at the shop" onClose={() => setOpen(false)}>
          <div className="grid gap-3.5">
            <p className="text-[13.5px] text-fg-2">
              Put in the references a shop or partner sent you. Only these count as used at the shop; what a
              member marks as used is counted on its own.
            </p>
            <Field label="References" hint="Any list works: everything that looks like RB-7K3M-9QTX is found">
              <textarea
                className={`${input} font-mono`}
                rows={5}
                placeholder="RB-7K3M-9QTX"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            <UploadButton
              kind="table"
              label="Excel or CSV"
              onParsed={(t) =>
                setText(
                  t.sheets
                    .flatMap((s) => s.rows.map((r) => r.join(' ')))
                    .join('\n')
                    .slice(0, 2_000_000),
                )
              }
            />
          </div>
          <FormEnd
            onClose={() => setOpen(false)}
            pending={pending}
            ready={refs.length > 0}
            label={`Confirm ${fmt(refs.length)}`}
            onSave={() =>
              run(
                async () => {
                  let counted = 0;
                  for (let i = 0; i < refs.length; i += AT_ONCE) {
                    const r = await confirmBenefitsAction(refs.slice(i, i + AT_ONCE));
                    if (!r.ok) return r;
                    counted += r.data.counted;
                  }
                  return { ok: true as const, data: { counted } };
                },
                (r) =>
                  void toast.success(
                    r.counted === refs.length
                      ? `${fmt(r.counted)} counted`
                      : `${fmt(r.counted)} counted. ${fmt(refs.length - r.counted)} were counted before or are not known.`,
                  ),
                () => {
                  setText('');
                  setOpen(false);
                },
              )
            }
          />
        </SmallModal>
      ) : null}
    </>
  );
}

/** A member's question about something they got, and the answer they read under My Rewards. */
export function Answer({ order: o, can }: { order: BenefitAdminOrder; can: boolean }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const { pending, run } = useDo();
  if (!o.help) return null;
  return (
    <>
      <button type="button" className={o.help.answer ? btn.ghost : btn.primary} onClick={() => setOpen(true)}>
        {o.help.answer || !can ? 'Question' : 'Answer'}
        <span className="sr-only"> about {o.ref}</span>
      </button>
      {open ? (
        <SmallModal title={`Question about ${o.title}`} onClose={() => setOpen(false)}>
          <div className="grid gap-3 text-left text-[13.5px]">
            <p className="text-fg-3">
              {o.name}, {o.ref}, {fmtDate(o.help.at)}
            </p>
            <blockquote className="whitespace-pre-wrap rounded-xl bg-surface-2 px-3.5 py-2.5">
              {o.help.text}
            </blockquote>
            {o.help.answer ? (
              <p>
                <b>Answered {fmtDate(o.help.answeredAt)}:</b> {o.help.answer}
              </p>
            ) : can ? (
              <Field
                label="Your answer"
                must
                hint="The member gets it as a notification and under My Rewards"
              >
                <textarea
                  className={input}
                  rows={4}
                  maxLength={600}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
              </Field>
            ) : null}
          </div>
          {can && !o.help.answer ? (
            <FormEnd
              onClose={() => setOpen(false)}
              pending={pending}
              ready={answer.trim().length >= 2}
              label="Send the answer"
              onSave={() =>
                run(
                  () => answerBenefitAction(o.orderId, answer.trim()),
                  'Answered',
                  () => setOpen(false),
                )
              }
            />
          ) : null}
        </SmallModal>
      ) : null}
    </>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import type { MessageStyle } from '@madp/contracts';
import {
  messageCreateAction,
  messagePreviewAction,
  messageSendAction,
  messageWithdrawAction,
} from '@/app/panel-actions';
import { CelebrationCard, isCelebration } from '@/components/celebration-card';
import { SmallModal } from '@/components/small-modal';
import { Card, CardHeader, btn, fmt, input } from '@/components/ui';
import { isLostAnswer } from '@/lib/lost-answer';
import { STYLE_LABEL } from '@/lib/message-style';

const STYLES: { key: MessageStyle; emoji: string; hint: string }[] = [
  { key: 'normal', emoji: '✉️', hint: 'A plain letter, for everyday news.' },
  { key: 'new_year', emoji: '🎆', hint: 'Night sky, fireworks and the new year in gold.' },
  { key: 'festival', emoji: '🎊', hint: 'Lanterns and bunting, for any festival.' },
  { key: 'thank_you', emoji: '💛', hint: 'Hearts, for milestones and thanks.' },
];
const BRAND: Record<string, { name: string; sign: string }> = {
  t2o: { name: 'Turn2Opinion', sign: '— The Turn2Opinion team' },
  mfr: { name: 'MyFrequentRewards', sign: 'MyFrequentRewards' },
  mho: { name: 'My Health Opinions', sign: 'The My Health Opinions team' },
};

interface Shown {
  title: string;
  subtitle?: string;
  body: string;
  cta?: string;
  ctaLabel?: string;
  style?: MessageStyle;
  sentAt?: string | null;
}

/** The message as a member sees it when they open it. */
function MemberView({ brand, m, teen = false }: { brand: string; m: Shown; teen?: boolean }) {
  const button = m.cta ? <span className={btn.primary}>{m.ctaLabel || 'Open'}</span> : null;
  if (!isCelebration(m.style))
    return (
      <article className="grid justify-items-start gap-3 rounded-3xl border border-border bg-surface p-5">
        <h3 className="text-[17px] font-bold text-fg">{m.title || 'Title'}</h3>
        {m.subtitle ? <p className="font-semibold">{m.subtitle}</p> : null}
        <p className="text-[14px] leading-relaxed whitespace-pre-line text-fg-2">
          {m.body || 'Your message'}
        </p>
        {button}
      </article>
    );
  return (
    <CelebrationCard
      key={m.style}
      style={m.style}
      brand={brand}
      title={m.title || 'Title'}
      subtitle={m.subtitle}
      body={m.body || 'Your message'}
      at={m.sentAt}
      logo={`/brands/${brand}.png`}
      brandName={BRAND[brand]?.name ?? brand.toUpperCase()}
      sign={BRAND[brand]?.sign}
      teen={teen}
      action={button}
    />
  );
}

export function MessagePreview({ brand, message }: { brand: string; message: Shown }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.ghost} onClick={() => setOpen(true)}>
        View
      </button>
      {open ? (
        <SmallModal title="As a member sees it" onClose={() => setOpen(false)}>
          <MemberView brand={brand} m={message} />
        </SmallModal>
      ) : null}
    </>
  );
}

const EMPTY = { title: '', subtitle: '', body: '', cta: '', ctaLabel: '', segment: '' };

export function MessageComposer({
  brand,
  styles,
  segments,
}: {
  brand: string;
  /** Whether the panel's member site can show the celebration looks (contract 1.17.0). */
  styles: boolean;
  segments: { key: string; label: string }[];
}) {
  const [pending, start] = useTransition();
  const [f, setF] = useState(EMPTY);
  const [style, setStyle] = useState<MessageStyle>('normal');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const save = () =>
    start(async () => {
      try {
        const r = await messageCreateAction({
          title: f.title,
          body: f.body,
          ...(f.subtitle ? { subtitle: f.subtitle } : {}),
          ...(f.cta ? { cta: f.cta, ctaLabel: f.ctaLabel } : {}),
          ...(style === 'normal' ? {} : { style }),
          ...(f.segment ? { filter: { categories: [f.segment] } } : {}),
        });
        if (!r.ok) return void toast.error(r.error);
        toast.success('Draft saved. Count and send it from the list.');
        setF(EMPTY);
        setStyle('normal');
      } catch (e) {
        // keep what was typed: the error page would lose it
        if (!isLostAnswer(e)) throw e;
        toast.warning(
          'MADP’s answer did not arrive. Your text is still here: copy it, reload the page and check the list before saving again.',
          { duration: 20_000 },
        );
      }
    });
  return (
    <Card>
      <CardHeader title="New message" hint="Saved as a draft. Links can only point inside the member area." />
      <div className="grid gap-5 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="grid content-start gap-3 text-[13px] md:grid-cols-2">
          <fieldset className="md:col-span-2">
            <legend className="mb-1.5">Style when the member opens it</legend>
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              {STYLES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={style === s.key}
                  disabled={!styles && s.key !== 'normal'}
                  onClick={() => setStyle(s.key)}
                  className={`grid content-start gap-0.5 rounded-2xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    style === s.key
                      ? 'border-accent bg-accent-soft ring-1 ring-accent'
                      : 'border-border hover:border-accent/50'
                  }`}
                >
                  <span className="text-[20px] leading-none" aria-hidden>
                    {s.emoji}
                  </span>
                  <b className="text-fg">{STYLE_LABEL[s.key]}</b>
                  <span className="text-[11.5px] text-fg-3">{s.hint}</span>
                </button>
              ))}
            </div>
            {styles ? null : (
              <p className="mt-1.5 text-[12px] text-fg-3">
                {brand.toUpperCase()} can show only Normal until its panel update is deployed. After that,
                press Check contract on Panel connections.
              </p>
            )}
          </fieldset>
          <label className="md:col-span-2">
            Title
            <input className={input} value={f.title} onChange={set('title')} maxLength={120} />
          </label>
          <label>
            Line under the title (optional)
            <input className={input} value={f.subtitle} onChange={set('subtitle')} maxLength={200} />
          </label>
          <label>
            Segment
            <select className={input} value={f.segment} onChange={set('segment')}>
              <option value="">All adults</option>
              {segments.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="md:col-span-2">
            Message
            <textarea
              className={`${input} min-h-32`}
              value={f.body}
              onChange={set('body')}
              maxLength={4000}
            />
            {brand === 'mho' ? (
              <span className="text-[12px] text-fg-3">
                Keep health out of MHO messages, also wishes such as “good health”.
              </span>
            ) : null}
          </label>
          <label>
            Button link (optional)
            <input className={input} value={f.cta} onChange={set('cta')} placeholder="/member/surveys" />
          </label>
          <label>
            Button label
            <input
              className={input}
              value={f.ctaLabel}
              onChange={set('ctaLabel')}
              placeholder="See surveys"
              maxLength={60}
            />
          </label>
          <div>
            <button
              className={btn.primary}
              disabled={pending || !f.title.trim() || !f.body.trim()}
              onClick={save}
            >
              Save draft
            </button>
          </div>
        </div>
        <div className="grid content-start gap-1.5 text-[13px]">
          <span>As the member sees it</span>
          <MemberView brand={brand} m={{ ...f, style }} teen={/minor/.test(f.segment)} />
        </div>
      </div>
    </Card>
  );
}

export function MessageRowActions({
  id,
  status,
  audiences,
}: {
  id: string;
  status: string;
  audiences: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState('');
  const [reason, setReason] = useState('');
  const [pv, setPv] = useState<{ recipients: number; teens: number } | null>(null);
  if (status === 'sent')
    return (
      <button
        className={btn.ghost}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await messageWithdrawAction(id, 'Withdrawn from the console');
            if (!r.ok) return void toast.error(r.error);
            toast.success('Withdrawn: it left members’ inboxes');
          })
        }
      >
        Withdraw
      </button>
    );
  if (status !== 'draft') return null;
  if (!open)
    return (
      <button className={btn.ghost} onClick={() => setOpen(true)}>
        Preview and send
      </button>
    );
  return (
    <div className="grid min-w-72 gap-2 text-[12px]">
      <select
        className={input}
        value={audience}
        onChange={(e) => {
          setAudience(e.target.value);
          setPv(null);
        }}
      >
        <option value="">The message's own segment</option>
        {audiences.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <button
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await messagePreviewAction(id, audience || undefined);
            if (!r.ok) return void toast.error(r.error);
            setPv(r.data);
          })
        }
      >
        Count recipients
      </button>
      {pv ? (
        <p>
          {fmt(pv.recipients)} members{pv.teens ? `, ${fmt(pv.teens)} of them teens` : ''}.
        </p>
      ) : null}
      <input
        className={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason"
      />
      <button
        className={btn.primary}
        disabled={pending || !pv || reason.trim().length < 5}
        onClick={() =>
          start(async () => {
            const r = await messageSendAction(id, reason, audience || undefined);
            if (!r.ok) return void toast.error(r.error);
            toast.success(`Sent to ${fmt(r.data.recipients)} member portals. No e-mail.`);
          })
        }
      >
        Send to portals
      </button>
    </div>
  );
}

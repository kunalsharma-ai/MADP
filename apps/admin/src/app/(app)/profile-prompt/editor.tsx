'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ProfilePromptSave, type ProfilePromptView } from '@madp/contracts';
import { profilePromptSaveAction } from '@/app/panel-actions';
import { BrandLogo } from '@/components/brand-logo';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, Stat, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { segmentName } from '@/lib/segment-names';

const BUTTON: Record<string, string> = {
  t2o: 'linear-gradient(90deg, #4f5bd5, #8b5cf6)',
  mfr: 'linear-gradient(90deg, #f97316, #ec4899)',
  mho: 'linear-gradient(90deg, #0d9488, #0ea5e9)',
};
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–');
/** What a member called Asha with 3 questions left would read. */
const sample = (s: string) => s.replaceAll('{name}', 'Asha').replaceAll('{left}', '3');

export function ProfilePromptEditor({
  brand,
  view,
}: {
  brand: string;
  view: ProfilePromptView & { canEdit: boolean };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const savedOn = view.segments.filter((s) => s.on).map((s) => s.category);
  const [on, setOn] = useState<string[]>(savedOn);
  const [texts, setTexts] = useState({ title: view.title, message: view.message, button: view.button });
  const [gapDays, setGapDays] = useState(String(view.gapDays));
  const [laterDays, setLaterDays] = useState(String(view.laterDays));
  const [reason, setReason] = useState('');
  const ro = !view.canEdit;

  const body = { on, ...texts, gapDays: Number(gapDays), laterDays: Number(laterDays), reason };
  const check = ProfilePromptSave.safeParse({ ...body, reason: 'only checked here' });
  const problem = (field: string) =>
    check.success ? null : (check.error.issues.find((i) => i.path[0] === field)?.message ?? null);
  const changed =
    [...on].sort().join() !== [...savedOn].sort().join() ||
    texts.title !== view.title ||
    texts.message !== view.message ||
    texts.button !== view.button ||
    body.gapDays !== view.gapDays ||
    body.laterDays !== view.laterDays;

  const sum = (k: 'members' | 'opened' | 'later' | 'completed') =>
    view.segments.reduce((t, s) => t + s[k], 0);
  const seen = sum('members');

  const flip = (category: string) =>
    setOn((l) => (l.includes(category) ? l.filter((c) => c !== category) : [...l, category]));
  const save = () =>
    start(async () => {
      const r = await profilePromptSaveAction(body);
      if (!r.ok) return void toast.error(r.error);
      setReason('');
      toast.success(`Saved on ${brand.toUpperCase()}. Members get it from their next visit.`);
      router.refresh();
    });

  const field = (key: 'title' | 'message' | 'button', label: string, max: number) => {
    const bad = problem(key);
    const props = {
      className: `${input} mt-1 ${bad ? 'border-red-500' : ''}`,
      value: texts[key],
      maxLength: max,
      disabled: ro,
      onChange: (e: { target: { value: string } }) => setTexts((t) => ({ ...t, [key]: e.target.value })),
    };
    return (
      <label className="block text-[13px] font-medium">
        <span className="flex justify-between gap-2">
          {label}
          <span className="num text-[11px] font-normal text-fg-3">
            {texts[key].length}/{max}
          </span>
        </span>
        {key === 'message' ? <textarea rows={3} {...props} /> : <input {...props} />}
        {bad ? <span className="text-[11px] font-normal text-red-600">{bad}</span> : null}
      </label>
    );
  };
  const days = (
    key: string,
    label: string,
    hint: string,
    value: string,
    set: (v: string) => void,
    max: number,
  ) => (
    <label className="block text-[13px] font-medium">
      {label}
      <input
        type="number"
        min={1}
        max={max}
        className={`${input} mt-1 ${problem(key) ? 'border-red-500' : ''}`}
        value={value}
        disabled={ro}
        onChange={(e) => set(e.target.value)}
      />
      <span className={`text-[11px] font-normal ${problem(key) ? 'text-red-600' : 'text-fg-3'}`}>
        {problem(key) ? `A whole number from 1 to ${max}` : hint}
      </span>
    </label>
  );

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Members who saw it" value={fmt(seen)} hint="Counted once each" />
        <Stat
          label="Clicked the button"
          value={fmt(sum('opened'))}
          hint={`${share(sum('opened'), seen)} of them`}
        />
        <Stat label="Chose Later" value={fmt(sum('later'))} hint={`${share(sum('later'), seen)} of them`} />
        <Stat
          label="Finished their profile"
          value={fmt(sum('completed'))}
          hint={`${share(sum('completed'), seen)} of them, after seeing it`}
          tone="teal"
        />
      </div>

      <Card>
        <CardHeader
          title="Who gets it"
          hint="Teens only get it once their guardian has agreed. Optional questions and locked profiles never trigger it."
        />
        <Table head={['Segment', 'Pop-up', 'Saw it', 'Clicked', 'Later', 'Finished']}>
          {view.segments.map((s) => {
            const isOn = on.includes(s.category);
            return (
              <tr key={s.category}>
                <td className="px-5 py-3">
                  <p className="font-medium">{segmentName(s.category)}</p>
                  <p className="font-mono text-[11px] text-fg-3">{s.category}</p>
                </td>
                <td className="px-5 py-3">
                  <span className="inline-flex items-center gap-2">
                    <Toggle
                      on={isOn}
                      onClick={() => flip(s.category)}
                      readOnly={ro}
                      pending={isOn !== s.on}
                      label={`Pop-up for ${segmentName(s.category)} (${s.category})`}
                    />
                    <ToggleLabel on={isOn} />
                    {isOn !== s.on ? <span className="text-[11px] text-warn">not saved yet</span> : null}
                  </span>
                </td>
                <td className="num px-5 py-3">{fmt(s.members)}</td>
                <td className="num px-5 py-3">{fmt(s.opened)}</td>
                <td className="num px-5 py-3">{fmt(s.later)}</td>
                <td className="num px-5 py-3">{fmt(s.completed)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Words and timing"
            hint="{name} becomes the member's first name, {left} the number of questions left."
            action={
              ro ? null : (
                <button
                  type="button"
                  className={btn.ghost}
                  onClick={() => {
                    const d = view.defaults;
                    setTexts({ title: d.title, message: d.message, button: d.button });
                    setGapDays(String(d.gapDays));
                    setLaterDays(String(d.laterDays));
                  }}
                >
                  Use the standard text
                </button>
              )
            }
          />
          <div className="grid gap-4 p-5">
            {field('title', 'Title', 80)}
            {field('message', 'Message', 300)}
            {field('button', 'Button', 30)}
            {brand === 'mho' ? (
              <p className="rounded-xl bg-warn-soft/40 px-3 py-2 text-[12px] text-fg-2">
                Please do not name a health condition or question here. Someone else may see the member&apos;s
                screen.
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              {days('gapDays', 'Show at most every … days', '1 = once a day', gapDays, setGapDays, 30)}
              {days(
                'laterDays',
                'Quiet days after “Later”',
                'No pop-up in this time',
                laterDays,
                setLaterDays,
                60,
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Preview" hint="An example member, Asha, with 3 questions left." />
          <div className="p-5">
            <div className="grid min-h-80 place-items-center rounded-2xl bg-gradient-to-br from-[#eef2ff] via-[#fdf2f8] to-[#ecfeff] p-6">
              <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center text-slate-800 shadow-[0_24px_60px_-24px_rgba(30,41,59,0.45)]">
                <BrandLogo panel={brand} size={64} className="mx-auto" />
                <p className="mt-3 break-words text-lg font-semibold leading-snug">{sample(texts.title)}</p>
                <p className="mt-2 break-words text-[13.5px] leading-relaxed text-slate-600">
                  {sample(texts.message)}
                </p>
                <span
                  className="mt-5 block break-words rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                  style={{ backgroundImage: BUTTON[brand] ?? BUTTON.t2o }}
                >
                  {sample(texts.button)}
                </span>
                <span className="mt-2 block text-[13px] font-medium text-slate-500">Later</span>
              </div>
            </div>
            <p className="mt-3 text-[12px] text-fg-3">
              The member site shows these words in its own design and colours.
            </p>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3 p-5">
          {ro ? (
            <p className="text-[13px] text-fg-3">You can look at this screen but not change it.</p>
          ) : (
            <>
              <label className="min-w-60 grow text-[13px] font-medium">
                Reason (goes into the audit log)
                <input
                  className={`${input} mt-1`}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Start with Consumer members"
                />
              </label>
              <button
                type="button"
                className={btn.primary}
                disabled={pending || !changed || !check.success || reason.trim().length < 5}
                onClick={save}
              >
                {pending ? 'Saving…' : 'Save'}
              </button>
            </>
          )}
          {view.updatedAt ? (
            <p className="w-full text-[12px] text-fg-3">
              Last changed {fmtDate(view.updatedAt)}
              {view.reason ? `: ${view.reason}` : ''}
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

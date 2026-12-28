'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { SocialRewardPlatform, SocialRewardSettingsSave, type SocialRewardSettings } from '@madp/contracts';
import { socialRewardSettingsAction } from '@/app/social-reward-actions';
import { BrandLogo } from '@/components/brand-logo';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Card, CardHeader, Table, btn, fmt, fmtDate, input } from '@/components/ui';
import { panelName } from '@/lib/panel-names';
import { segmentName } from '@/lib/segment-names';
import { ACTIVITY, PLATFORM } from '@/lib/social-rewards';

const BUTTON: Record<string, string> = {
  t2o: 'linear-gradient(90deg, #4f5bd5, #8b5cf6)',
  mfr: 'linear-gradient(90deg, #f97316, #ec4899)',
  mho: 'linear-gradient(90deg, #0d9488, #0ea5e9)',
};
const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Tick({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  children: string;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-[13px] font-medium">
      <input
        type="checkbox"
        className="accent-accent"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      {children}
    </label>
  );
}

export function SocialRewardsEditor({
  brand,
  view,
}: {
  brand: string;
  view: SocialRewardSettings & { canEdit: boolean };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState(() => {
    const { live, activities, tag, waitDays, teensConfirmed, popup } = view;
    const accounts = Object.fromEntries(view.accounts.map((a) => [a.platform, a.url]));
    return {
      live,
      activities,
      accounts: accounts as Record<string, string>,
      tag,
      waitDays,
      teensConfirmed,
      popup,
    };
  });
  const [first] = useState(() => JSON.stringify(draft));
  const [reason, setReason] = useState('');
  const ro = !view.canEdit;
  const teens = view.segments.filter((s) => s.teen).map((s) => s.category);

  const body: SocialRewardSettingsSave = {
    ...draft,
    accounts: SocialRewardPlatform.options
      .filter((p) => draft.accounts[p]?.trim())
      .map((platform) => ({ platform, url: draft.accounts[platform]!.trim() })),
    reason: reason.trim(),
  };
  const check = SocialRewardSettingsSave.safeParse({ ...body, reason: 'only checked here' });
  const teenOn = [...draft.activities, draft.popup].some((x) => x.on.some((c) => teens.includes(c)));
  const problem = !check.success
    ? `${check.error.issues[0]!.path.join(' ')}: ${check.error.issues[0]!.message}`
    : draft.activities.some((a) => a.keepHours > draft.waitDays * 24)
      ? 'A post can’t have to stay public longer than the days until the points.'
      : teenOn && !draft.teensConfirmed
        ? 'Teens are switched on. Confirm the guardian wording first.'
        : draft.live && !body.accounts.length
          ? 'Add at least one official account before you switch the section on.'
          : null;

  const setActivity = (key: string, v: Partial<(typeof draft.activities)[number]>) =>
    setDraft((d) => ({ ...d, activities: d.activities.map((a) => (a.key === key ? { ...a, ...v } : a)) }));
  const setPopup = (v: Partial<typeof draft.popup>) =>
    setDraft((d) => ({ ...d, popup: { ...d.popup, ...v } }));
  const save = () =>
    start(async () => {
      const r = await socialRewardSettingsAction(body);
      if (!r.ok) return void toast.error(r.error);
      toast.success('Saved. Members see it from their next visit.');
      router.refresh();
    });
  const number = (label: string, value: number, set: (n: number) => void, max: number) => (
    <input
      type="number"
      min={1}
      max={max}
      aria-label={label}
      className={`${input} num w-24 py-1`}
      value={value || ''}
      disabled={ro}
      onChange={(e) => set(Number(e.target.value))}
    />
  );
  const words = (key: 'title' | 'message' | 'button', label: string, max: number) => (
    <label className="block text-[13px] font-medium">
      {label}
      {key === 'message' ? (
        <textarea
          rows={3}
          maxLength={max}
          disabled={ro}
          className={`${input} mt-1`}
          value={draft.popup[key]}
          onChange={(e) => setPopup({ [key]: e.target.value })}
        />
      ) : (
        <input
          maxLength={max}
          disabled={ro}
          className={`${input} mt-1`}
          value={draft.popup[key]}
          onChange={(e) => setPopup({ [key]: e.target.value })}
        />
      )}
    </label>
  );

  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader
          title={`Social Media Rewards on ${panelName(brand)}`}
          hint="Off: members see no section and no pop-up. Everyone still sees what they already sent."
          action={
            <span className="inline-flex items-center gap-2">
              <Toggle
                on={draft.live}
                readOnly={ro}
                pending={draft.live !== view.live}
                label="Section live for members"
                onClick={() => setDraft((d) => ({ ...d, live: !d.live }))}
              />
              <ToggleLabel on={draft.live} onText="Live" />
            </span>
          }
        />
        <Table
          head={[
            'Activity',
            ...view.segments.map((s) => segmentName(s.category)),
            'Points',
            'Stay public (hours)',
            'Per 30 days',
          ]}
        >
          {draft.activities.map((a) => (
            <tr key={a.key}>
              <td className="px-5 py-3">
                <p className="font-medium">{ACTIVITY[a.key].name}</p>
                <p className="text-[11px] text-fg-3">{ACTIVITY[a.key].proof}</p>
              </td>
              {view.segments.map((s) => (
                <td key={s.category} className="px-5 py-3">
                  <Toggle
                    size="sm"
                    on={a.on.includes(s.category)}
                    readOnly={ro}
                    label={`${ACTIVITY[a.key].name} for ${segmentName(s.category)}`}
                    onClick={() => setActivity(a.key, { on: flip(a.on, s.category) })}
                  />
                </td>
              ))}
              <td className="px-5 py-3">
                {number(
                  `Points for ${ACTIVITY[a.key].name}`,
                  a.points,
                  (points) => setActivity(a.key, { points }),
                  100_000,
                )}
              </td>
              <td className="px-5 py-3">
                {number(
                  `Hours for ${ACTIVITY[a.key].name}`,
                  a.keepHours,
                  (keepHours) => setActivity(a.key, { keepHours }),
                  720,
                )}
              </td>
              <td className="px-5 py-3">
                {['follow', 'subscribe'].includes(a.key) ? (
                  <span className="text-[12px] text-fg-3">once per account</span>
                ) : (
                  number(
                    `Limit for ${ACTIVITY[a.key].name}`,
                    a.perMonth,
                    (perMonth) => setActivity(a.key, { perMonth }),
                    31,
                  )
                )}
              </td>
            </tr>
          ))}
        </Table>
        <div className="grid gap-3 px-5 py-4 text-[12.5px] text-fg-2">
          <p>
            YouTube and Meta do not allow rewards for follows, subscriptions, likes or shares, and may act
            against the official page. Posts, videos and stories are the safer choice.
          </p>
          {teens.length ? (
            <Tick
              checked={draft.teensConfirmed}
              disabled={ro}
              onChange={() => setDraft((d) => ({ ...d, teensConfirmed: !d.teensConfirmed }))}
            >
              The guardian wording for teens is approved
            </Tick>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Official accounts and rules"
          hint="Members see these in the section. Leave a platform empty to leave it out."
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {SocialRewardPlatform.options.map((p) => (
            <label key={p} className="block text-[13px] font-medium">
              {PLATFORM[p]}
              <input
                className={`${input} mt-1`}
                value={draft.accounts[p] ?? ''}
                placeholder="https://"
                maxLength={300}
                disabled={ro}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, accounts: { ...d.accounts, [p]: e.target.value } }))
                }
              />
            </label>
          ))}
          <label className="block text-[13px] font-medium">
            Tag every post must carry
            <input
              className={`${input} mt-1`}
              value={draft.tag}
              placeholder="e.g. #MyPanelName"
              maxLength={120}
              disabled={ro}
              onChange={(e) => setDraft((d) => ({ ...d, tag: e.target.value }))}
            />
            <span className="text-[11px] font-normal text-fg-3">
              Members are always told to mark the post as an ad, because they are rewarded for it.
            </span>
          </label>
          <label className="block text-[13px] font-medium">
            Days from the submission to the points
            <span className="mt-1 block">
              {number(
                'Days to the points',
                draft.waitDays,
                (waitDays) => setDraft((d) => ({ ...d, waitDays })),
                30,
              )}
            </span>
          </label>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Launch pop-up"
            hint="At most once a day, and never again once the member has opened the section."
          />
          <div className="grid gap-4 p-5">
            <div className="flex flex-wrap gap-2">
              {view.segments.map((s) => (
                <Tick
                  key={s.category}
                  checked={draft.popup.on.includes(s.category)}
                  disabled={ro}
                  onChange={() => setPopup({ on: flip(draft.popup.on, s.category) })}
                >
                  {segmentName(s.category)}
                </Tick>
              ))}
            </div>
            {words('title', 'Title', 80)}
            {words('message', 'Message', 300)}
            {words('button', 'Button', 30)}
            <div className="grid grid-cols-2 gap-4 text-[13px] font-medium">
              <span>
                Quiet days after “Maybe later”
                <span className="mt-1 block">
                  {number('Quiet days', draft.popup.laterDays, (laterDays) => setPopup({ laterDays }), 60)}
                </span>
              </span>
              <span>
                Show at most … times
                <span className="mt-1 block">
                  {number('Times shown', draft.popup.maxShown, (maxShown) => setPopup({ maxShown }), 10)}
                </span>
              </span>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Preview" hint="The panel shows these words in its own design, with animation." />
          <div className="p-5">
            <div className="grid place-items-center rounded-2xl bg-gradient-to-br from-[#eef2ff] via-[#fdf2f8] to-[#ecfeff] p-6">
              <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center text-slate-800 shadow-lg">
                <BrandLogo panel={brand} size={56} className="mx-auto" />
                <p className="mt-3 text-lg font-semibold leading-snug break-words">{draft.popup.title}</p>
                <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 break-words">
                  {draft.popup.message}
                </p>
                <span
                  className="mt-5 block rounded-xl px-4 py-2.5 text-sm font-semibold text-white break-words"
                  style={{ backgroundImage: BUTTON[brand] ?? BUTTON.t2o }}
                >
                  {draft.popup.button}
                </span>
                <span className="mt-2 block text-[13px] font-medium text-slate-500">Maybe later</span>
              </div>
            </div>
          </div>
          <Table head={['Segment', 'Saw it', 'Opened the section', 'Maybe later']}>
            {view.segments.map((s) => (
              <tr key={s.category}>
                <td className="px-5 py-2">{segmentName(s.category)}</td>
                <td className="num px-5 py-2">{fmt(s.saw)}</td>
                <td className="num px-5 py-2">{fmt(s.opened)}</td>
                <td className="num px-5 py-2">{fmt(s.later)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3 p-5">
          {ro ? (
            <p className="text-[13px] text-fg-3">You can look at these settings but not change them.</p>
          ) : (
            <>
              <label className="min-w-60 grow text-[13px] font-medium">
                Reason (goes into the audit log)
                <input
                  className={`${input} mt-1`}
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Start with posts and videos"
                />
              </label>
              <button
                type="button"
                className={btn.primary}
                disabled={
                  pending || Boolean(problem) || JSON.stringify(draft) === first || body.reason.length < 5
                }
                onClick={save}
              >
                {pending ? 'Saving…' : draft.live && !view.live ? 'Save and go live' : 'Save'}
              </button>
              {problem ? <p className="w-full text-[12.5px] text-danger">{problem}</p> : null}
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

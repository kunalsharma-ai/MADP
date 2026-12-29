'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { profileCreateAction } from '@/app/panel-actions';
import { btn, input } from '@/components/ui';
import { SmallModal } from '@/components/small-modal';
import { MadpSpin } from '@/components/madp-logo';

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
const whole = (s: string) => (s.trim() === '' ? null : Number(s));

/**
 * "New profile" on the Profiles screen (contract 1.10.0, admin.profiles.create). The panel creates the profile switched
 * off and empty, so members see nothing yet. MADP then opens the questionnaire builder for it: its questions go in
 * through a draft that a second admin approves, and the profile is switched on here afterwards.
 */
export function NewProfile({
  category,
  segmentLabel,
  offered,
  canCreate,
}: {
  category: string;
  segmentLabel: string;
  offered: boolean;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [points, setPoints] = useState('');
  const [minutes, setMinutes] = useState('');
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  if (!canCreate) return null;
  const theSlug = slugTouched ? slug : slugOf(name);
  const p = whole(points);
  const m = whole(minutes);
  const numbersOk =
    (p === null || (Number.isInteger(p) && p >= 0 && p <= 10_000)) &&
    (m === null || (Number.isInteger(m) && m >= 1 && m <= 120));
  const ok =
    name.trim().length > 0 &&
    /^[a-z0-9][a-z0-9_-]{0,79}$/.test(theSlug) &&
    numbersOk &&
    reason.trim().length >= 5;

  const save = () =>
    start(async () => {
      const r = await profileCreateAction({
        category,
        slug: theSlug,
        name: name.trim(),
        ...(p !== null ? { points: p } : {}),
        ...(m !== null ? { estimatedMinutes: m } : {}),
        reason: reason.trim(),
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success('Profile added, switched off. Now add its questions.');
      setOpen(false);
      router.push(`/questionnaires?${new URLSearchParams({ category, slug: theSlug })}`);
    });

  return (
    <>
      <button
        type="button"
        className={btn.primary}
        onClick={() => (offered ? setOpen(true) : toast.error(NOT_YET))}
        title={offered ? undefined : NOT_YET}
        aria-disabled={!offered}
      >
        <Plus className="size-4" aria-hidden /> New profile
      </button>
      {open ? (
        <SmallModal title={`New ${segmentLabel} profile`} onClose={() => setOpen(false)}>
          <div className="grid gap-3 text-[13px]">
            <p className="text-fg-2">
              The profile is added switched off and empty, so members don’t see it yet. Next, the
              questionnaire builder opens to add its questions; a second admin approves them. Switch it on
              here when it is ready.
            </p>
            <label className="grid gap-1">
              <span className="font-medium text-fg-2">Name</span>
              <input
                className={input}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="grid gap-1">
              <span className="font-medium text-fg-2">Key (slug): lower case letters, digits, - and _</span>
              <input
                className={`${input} font-mono`}
                value={theSlug}
                maxLength={80}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1">
                <span className="font-medium text-fg-2">Points (optional)</span>
                <input
                  className={input}
                  inputMode="numeric"
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                <span className="font-medium text-fg-2">Minutes (optional)</span>
                <input
                  className={input}
                  inputMode="numeric"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
            </div>
            <label className="grid gap-1">
              <span className="font-medium text-fg-2">Reason (for the audit log)</span>
              <input
                className={input}
                value={reason}
                maxLength={500}
                placeholder="At least 5 characters"
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btn.primary} disabled={!ok || pending} onClick={save}>
                {pending ? <MadpSpin className="size-4" /> : null}
                Add profile
              </button>
            </div>
          </div>
        </SmallModal>
      ) : null}
    </>
  );
}

const NOT_YET =
  'This panel can’t add profiles from MADP yet: its panel build needs the update with contract 1.10.0. Nothing was changed.';

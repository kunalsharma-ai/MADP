'use client';

import { useState } from 'react';
import {
  BENEFIT_DELIVERIES,
  BENEFIT_DELIVERY_LABELS,
  type BenefitAdminReward,
  type BenefitDelivery,
  type BenefitDesk,
  type SaveBenefitReward,
} from '@madp/contracts';
import { saveBenefitRewardAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { input } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  Choose,
  CountryPick,
  Field,
  FormEnd,
  Num,
  PictureField,
  Switch,
  fromBox,
  toBox,
  useDo,
} from '../lib';

/** A reward as it is sent back when only one thing of it changes. The coupon code stays as it is. */
export const valuesOf = (r: BenefitAdminReward): SaveBenefitReward => ({
  categoryId: r.categoryId,
  brandId: r.brandId,
  title: r.title,
  description: r.description,
  how: r.how,
  terms: r.terms,
  pictureId: r.pictureId,
  delivery: r.delivery,
  worth: r.worth,
  points: r.points,
  prizeOnly: r.prizeOnly,
  url: r.url,
  affiliate: r.affiliate,
  stock: r.stock,
  countries: r.countries,
  from: r.from,
  to: r.to,
  validDays: r.validDays,
  perPerson: r.perPerson,
  minStreak: r.minStreak,
  featured: r.featured,
  on: r.on,
});
const HINT: Record<BenefitDelivery, string> = {
  codes: 'You upload a list of codes. Each member gets one, and the number of codes is the stock.',
  shared: 'Everybody gets the same coupon code, for example WELCOME10.',
  link: 'Opens the partner’s page. Good for affiliate offers.',
  manual: 'A request waits under Requests until somebody of your team delivers it.',
};

export function RewardForm({
  reward,
  desk,
  onClose,
  onCodes,
}: {
  reward: BenefitAdminReward | null;
  desk: BenefitDesk;
  onClose: () => void;
  onCodes: (id: string) => void;
}) {
  const { pending, run } = useDo();
  const [v, setV] = useState<SaveBenefitReward>(() =>
    reward
      ? valuesOf(reward)
      : {
          categoryId: desk.categories[0]?.categoryId ?? '',
          brandId: null,
          title: '',
          delivery: 'codes',
          points: 1000,
          countries: [],
          stock: null,
          on: false,
        },
  );
  const set = (x: Partial<SaveBenefitReward>) => setV((o) => ({ ...o, ...x }));
  const used = !!reward && (reward.stockNow.given > 0 || (reward.stockNow.left ?? 0) > 0);
  const save = () =>
    run(
      () =>
        saveBenefitRewardAction(reward?.rewardId ?? null, {
          ...v,
          title: v.title.trim(),
          url: v.url?.trim() || null,
          code: v.code?.trim() || undefined,
        }),
      'Saved',
      (d) => {
        // A new voucher needs its codes next.
        const id = reward
          ? null
          : d.rewards.find((r) => !desk.rewards.some((o) => o.rewardId === r.rewardId));
        if (id?.delivery === 'codes') onCodes(id.rewardId);
        else onClose();
      },
    );
  return (
    <SmallModal wide title={reward ? `Change ${reward.title}` : 'Add a reward'} onClose={onClose}>
      <div className="grid gap-5">
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium">How does the member get it?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {BENEFIT_DELIVERIES.map((k) => (
              <label
                key={k}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2.5 text-[13px] transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
                  v.delivery === k ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent/50',
                  used && v.delivery !== k && 'pointer-events-none opacity-40',
                )}
              >
                <input
                  type="radio"
                  name="delivery"
                  className="sr-only"
                  checked={v.delivery === k}
                  disabled={used}
                  onChange={() => set({ delivery: k, stock: k === 'manual' ? 10 : null })}
                />
                <span className="block font-semibold">{BENEFIT_DELIVERY_LABELS[k]}</span>
                <span className="text-[12px] text-fg-3">{HINT[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Title" must hint="For example “₹100 gift voucher”">
            <input
              className={input}
              maxLength={80}
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Points" must hint="0 makes it free">
            <Num value={v.points} onChange={(n) => set({ points: n ?? 0 })} />
          </Field>
          <Field label="Category" must>
            <Choose value={v.categoryId} onChange={(categoryId) => set({ categoryId })}>
              {desk.categories.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.name}
                </option>
              ))}
            </Choose>
          </Field>
          <Field label="Brand" optional hint="Add brands in the Brands tab">
            <Choose value={v.brandId ?? ''} onChange={(b) => set({ brandId: b || null })}>
              <option value="">No brand</option>
              {desk.brands.map((b) => (
                <option key={b.brandId} value={b.brandId}>
                  {b.name}
                </option>
              ))}
            </Choose>
          </Field>
          <div className="grid gap-1 text-[13px]">
            <span className="font-medium">
              Worth <span className="ml-1 text-[11.5px] font-normal text-fg-3">optional</span>
            </span>
            <span className="flex gap-2">
              <input
                className={input}
                type="number"
                min={0}
                step="any"
                aria-label="Amount printed on it"
                placeholder="100"
                value={v.worth?.amount ?? ''}
                onChange={(e) =>
                  set({
                    worth: Number(e.target.value)
                      ? { amount: Number(e.target.value), currency: v.worth?.currency ?? 'INR' }
                      : null,
                  })
                }
              />
              <input
                className={`${input} max-w-24 uppercase`}
                aria-label="Currency"
                maxLength={3}
                placeholder="INR"
                disabled={!v.worth}
                value={v.worth?.currency ?? ''}
                onChange={(e) =>
                  v.worth && set({ worth: { ...v.worth, currency: e.target.value.toUpperCase() } })
                }
              />
            </span>
          </div>
          {v.delivery === 'shared' ? (
            <Field
              label="Coupon code"
              must={!reward}
              hint={reward?.codeEnd ? `Now ${reward.codeEnd}. Leave empty to keep it.` : undefined}
            >
              <input
                className={input}
                maxLength={200}
                autoComplete="off"
                value={v.code ?? ''}
                onChange={(e) => set({ code: e.target.value })}
              />
            </Field>
          ) : null}
          {v.delivery === 'shared' || v.delivery === 'link' ? (
            <Field
              label={v.delivery === 'link' ? 'Address of the offer' : 'Address of the shop'}
              must={v.delivery === 'link'}
              optional={v.delivery !== 'link'}
              hint={
                v.delivery === 'link'
                  ? 'Write {click} where the partner wants a click number, to count results'
                  : undefined
              }
            >
              <input
                className={input}
                type="url"
                placeholder="https://"
                value={v.url ?? ''}
                onChange={(e) => set({ url: e.target.value })}
              />
            </Field>
          ) : null}
          {v.delivery === 'codes' ? null : (
            <Field
              label="How many"
              must={v.delivery === 'manual'}
              optional={v.delivery !== 'manual'}
              hint="Out of stock by itself when they are gone"
            >
              <Num
                value={v.stock ?? null}
                none={null}
                placeholder={v.delivery === 'manual' ? '10' : 'No limit'}
                onChange={(stock) => set({ stock })}
              />
            </Field>
          )}
          <Field label="Description" optional wide>
            <textarea
              className={input}
              rows={2}
              maxLength={600}
              value={v.description ?? ''}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <Field label="How to use it" optional hint="Shown with the code in My Rewards">
            <textarea
              className={input}
              rows={3}
              maxLength={1500}
              value={v.how ?? ''}
              onChange={(e) => set({ how: e.target.value })}
            />
          </Field>
          <Field label="Terms" optional hint="Shown before the member confirms">
            <textarea
              className={input}
              rows={3}
              maxLength={3000}
              value={v.terms ?? ''}
              onChange={(e) => set({ terms: e.target.value })}
            />
          </Field>
          <PictureField
            label="Picture"
            value={v.pictureId ?? null}
            onChange={(pictureId) => set({ pictureId })}
          />
          <div className="grid content-start gap-1 text-[13px]">
            <span className="font-medium">Countries</span>
            <CountryPick
              label="Add a country for this reward"
              none="Everywhere"
              value={v.countries ?? []}
              onChange={(countries) => set({ countries })}
            />
          </div>
          <Field label="Opens" optional hint="In your own time zone">
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.from)}
              onChange={(e) => set({ from: fromBox(e.target.value) })}
            />
          </Field>
          <Field label="Closes" optional>
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.to)}
              onChange={(e) => set({ to: fromBox(e.target.value) })}
            />
          </Field>
          <Field label="Days to use it" optional hint="Counted from the day the member gets it">
            <Num
              value={v.validDays ?? null}
              none={null}
              min={1}
              placeholder="No last day"
              onChange={(validDays) => set({ validDays })}
            />
          </Field>
          <Field label="Most for one person" hint="0: no limit">
            <Num value={v.perPerson ?? 0} onChange={(n) => set({ perPerson: n ?? 0 })} />
          </Field>
          <Field label="Streak needed, in days" hint="0: for everybody">
            <Num value={v.minStreak ?? 0} onChange={(n) => set({ minStreak: n ?? 0 })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Switch on={!!v.on} onChange={(on) => set({ on })} label="On" hint="Members can see it" />
          <Switch
            on={!!v.featured}
            onChange={(featured) => set({ featured })}
            label="Featured"
            hint="At the top of the page"
          />
          <Switch
            on={!!v.prizeOnly}
            onChange={(prizeOnly) => set({ prizeOnly })}
            label="Prize only"
            hint="Can only be won, not taken for points"
          />
          <Switch
            on={!!v.affiliate}
            onChange={(affiliate) => set({ affiliate })}
            label="Affiliate"
            hint="We may earn something: this is written beside the button"
          />
        </div>
      </div>
      <FormEnd
        onClose={onClose}
        onSave={save}
        pending={pending}
        ready={v.title.trim().length >= 2 && !!v.categoryId}
        label={!reward && v.delivery === 'codes' ? 'Save and add codes' : 'Save'}
      />
    </SmallModal>
  );
}

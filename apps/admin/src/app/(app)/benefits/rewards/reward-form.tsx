'use client';

import { useState } from 'react';
import {
  BENEFIT_ART_COLORS,
  BENEFIT_DELIVERIES,
  BENEFIT_DELIVERY_LABELS,
  BENEFIT_OFFERS,
  BENEFIT_OFFER_LABELS,
  BENEFIT_TAGS,
  BENEFIT_TAG_LABELS,
  type BenefitAdminReward,
  type BenefitDelivery,
  type BenefitDesk,
  type BenefitOffer,
  type SaveBenefitReward,
} from '@madp/contracts';
import { saveBenefitRewardAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { btn, input } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  ArtPick,
  AudienceField,
  Choose,
  Colours,
  CountryPick,
  Field,
  FormEnd,
  Num,
  PictureField,
  Switch,
  audienceWords,
  fromBox,
  toBox,
  useDo,
} from '../lib';
import { OfferPreview } from '../look';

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
  offer: r.offer,
  percent: r.percent,
  minSpend: r.minSpend,
  maxOff: r.maxOff,
  currency: r.currency,
  tag: r.tag,
  art: r.art,
  colors: r.colors,
  useFrom: r.useFrom,
  useTo: r.useTo,
  teaser: r.teaser,
  audience: r.audience,
  campaignId: r.campaignId,
  notify: r.notify,
});
const OFFER_HINT: Record<BenefitOffer, string> = {
  gift_card: 'Money to spend, for example ₹500',
  percent: 'For example 20% off',
  fixed: 'For example ₹300 off',
  bogo: 'One more for free',
  cashback: 'Only when the partner really pays it back',
  deal: 'The partner’s own offer, on their site',
};
/** One group of the form. */
const Part = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <fieldset className="grid gap-3.5 rounded-2xl border border-border bg-surface p-4 shadow-soft">
    <legend className="sr-only">{title}</legend>
    <div aria-hidden>
      <p className="text-[15px] font-bold">{title}</p>
      {hint ? <p className="text-[12.5px] text-fg-3">{hint}</p> : null}
    </div>
    {children}
  </fieldset>
);
const HINT: Record<BenefitDelivery, string> = {
  codes: 'You upload a list of codes. Each member gets one, and the number of codes is the stock.',
  shared: 'Everybody gets the same coupon code, for example WELCOME10.',
  link: 'Opens the partner’s page. Good for affiliate offers.',
  manual: 'A request waits under Requests until somebody of your team delivers it.',
};

export function RewardForm({
  reward,
  desk,
  canTell,
  onClose,
  onCodes,
}: {
  reward: BenefitAdminReward | null;
  desk: BenefitDesk;
  /** May send members a notice. */
  canTell: boolean;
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
          offer: 'gift_card',
          art: 'bag',
          colors: BENEFIT_ART_COLORS.bag,
          currency: 'INR',
          perPerson: 1,
          notify: { on: canTell, title: '', text: '' },
        },
  );
  const set = (x: Partial<SaveBenefitReward>) => setV((o) => ({ ...o, ...x }));
  const used = !!reward && (reward.stockNow.given > 0 || (reward.stockNow.left ?? 0) > 0);
  const offer = v.offer ?? 'deal';
  const currency = v.worth?.currency ?? v.currency ?? 'INR';
  const brand = desk.brands.find((b) => b.brandId === v.brandId) ?? null;
  const told = reward?.told != null;
  const later = !!v.from && new Date(v.from) > new Date();
  const money = (
    label: string,
    value: number | null | undefined,
    on: (n: number | null) => void,
    hint?: string,
  ) => (
    <Field label={`${label} (${currency})`} optional hint={hint}>
      <Num
        value={value ?? null}
        none={null}
        step="any"
        placeholder="No limit"
        onChange={(n) => on(n || null)}
      />
    </Field>
  );
  const ready = v.title.trim().length >= 2 && !!v.categoryId;
  const save = (on: boolean) =>
    run(
      () =>
        saveBenefitRewardAction(reward?.rewardId ?? null, {
          ...v,
          title: v.title.trim(),
          url: v.url?.trim() || null,
          code: v.code?.trim() || undefined,
          percent: offer === 'percent' ? v.percent : null,
          currency,
          on,
        }),
      !on
        ? reward?.publishedAt
          ? 'Saved, and paused'
          : 'Saved as a draft'
        : later
          ? 'Scheduled'
          : 'Published',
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
    <SmallModal
      wide="xl"
      title={reward ? `Change ${reward.title}` : 'New gift card, voucher or deal'}
      onClose={onClose}
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid gap-4">
          <Part title="What it is">
            <div role="group" aria-label="Kind of offer" className="flex flex-wrap gap-2">
              {BENEFIT_OFFERS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={offer === k}
                  className={cn(
                    'min-h-9 rounded-full border px-3.5 text-[13px] font-medium transition',
                    offer === k
                      ? 'border-transparent bg-accent text-white'
                      : 'border-border bg-surface hover:border-accent/50',
                  )}
                  onClick={() =>
                    set({ offer: k, ...(k === 'deal' && !used ? { delivery: 'link', affiliate: true } : {}) })
                  }
                >
                  {BENEFIT_OFFER_LABELS[k]}
                </button>
              ))}
            </div>
            <p className="-mt-1 text-[12px] text-fg-3">{OFFER_HINT[offer]}</p>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Title" must hint="For example “Shopping gift card”">
                <input
                  className={input}
                  maxLength={80}
                  value={v.title}
                  onChange={(e) => set({ title: e.target.value })}
                />
              </Field>
              <Field label="Price in SampCoins" must hint="Only this much is taken. 0 makes it free.">
                <Num value={v.points} onChange={(n) => set({ points: n ?? 0 })} />
              </Field>
              {offer === 'percent' ? (
                <Field label="Percent off" must>
                  <Num
                    value={v.percent ?? null}
                    none={null}
                    min={1}
                    max={100}
                    placeholder="20"
                    onChange={(percent) => set({ percent })}
                  />
                </Field>
              ) : null}
              {offer === 'percent' || offer === 'bogo' ? null : (
                <div className="grid content-start gap-1 text-[13px]">
                  <span className="font-medium">
                    {offer === 'gift_card' ? 'Value' : 'Amount'}
                    {['gift_card', 'fixed'].includes(offer) && v.delivery !== 'link' ? (
                      <span className="ml-0.5 text-danger" aria-hidden>
                        *
                      </span>
                    ) : (
                      <span className="ml-1 text-[11.5px] font-normal text-fg-3">optional</span>
                    )}
                  </span>
                  <span className="flex gap-2">
                    <input
                      className={input}
                      type="number"
                      min={0}
                      step="any"
                      aria-label="Amount printed on it"
                      placeholder="500"
                      value={v.worth?.amount ?? ''}
                      onChange={(e) =>
                        set({
                          worth: Number(e.target.value) ? { amount: Number(e.target.value), currency } : null,
                        })
                      }
                    />
                    <input
                      className={`${input} max-w-24 uppercase`}
                      aria-label="Currency"
                      maxLength={3}
                      placeholder="INR"
                      value={currency}
                      onChange={(e) => {
                        const c = e.target.value.toUpperCase();
                        set({ currency: c, ...(v.worth ? { worth: { ...v.worth, currency: c } } : {}) });
                      }}
                    />
                  </span>
                </div>
              )}
              {offer === 'gift_card'
                ? null
                : money('Smallest order', v.minSpend, (minSpend) => set({ minSpend }), 'On orders over this')}
              {offer === 'percent' || offer === 'cashback'
                ? money('Most it takes off', v.maxOff, (maxOff) => set({ maxOff }))
                : null}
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
              <Field label="Words on the card" hint="“First reward” is for people who never took one">
                <Choose value={v.tag ?? 'none'} onChange={(t) => set({ tag: t as typeof v.tag })}>
                  {BENEFIT_TAGS.map((t) => (
                    <option key={t} value={t}>
                      {BENEFIT_TAG_LABELS[t] || 'None'}
                    </option>
                  ))}
                </Choose>
              </Field>
              <Field label="Campaign" optional hint="Pausing a campaign pauses everything in it">
                <Choose value={v.campaignId ?? ''} onChange={(c) => set({ campaignId: c || null })}>
                  <option value="">No campaign</option>
                  {desk.campaigns.map((c) => (
                    <option key={c.campaignId} value={c.campaignId}>
                      {c.title}
                    </option>
                  ))}
                </Choose>
              </Field>
            </div>
          </Part>

          <Part title="Look">
            <ArtPick value={v.art ?? 'gift'} onChange={(art, colors) => art && set({ art, colors })} />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="grid content-start gap-1 text-[13px]">
                <span className="font-medium">Colours</span>
                <Colours value={v.colors ?? BENEFIT_ART_COLORS.gift} onChange={(colors) => set({ colors })} />
              </div>
              <PictureField
                label="Picture instead of the drawing"
                value={v.pictureId ?? null}
                onChange={(pictureId) => set({ pictureId })}
              />
            </div>
          </Part>

          <Part title="How the member gets it">
            <div className="grid gap-2 sm:grid-cols-2">
              {BENEFIT_DELIVERIES.map((k) => (
                <label
                  key={k}
                  className={cn(
                    'cursor-pointer rounded-xl border px-3 py-2.5 text-[13px] transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
                    v.delivery === k
                      ? 'border-accent bg-accent-soft'
                      : 'border-border hover:border-accent/50',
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
            <div className="grid gap-3.5 sm:grid-cols-2">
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
              <Field label="Most for one person" hint="1: once, then it is finished for them. 0: no limit">
                <Num value={v.perPerson ?? 1} onChange={(n) => set({ perPerson: n ?? 0 })} />
              </Field>
              <Field label="Streak needed, in days" hint="0: for everybody">
                <Num value={v.minStreak ?? 0} onChange={(n) => set({ minStreak: n ?? 0 })} />
              </Field>
            </div>
          </Part>

          <Part title="Words for the member">
            <div className="grid gap-3.5 sm:grid-cols-2">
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
            </div>
          </Part>

          <Part title="Who gets it">
            <AudienceField value={v.audience} onChange={(audience) => set({ audience })} desk={desk} />
            <div className="grid gap-1 text-[13px]">
              <span className="font-medium">Countries</span>
              <CountryPick
                label="Add a country for this reward"
                none="Everywhere"
                value={v.countries ?? []}
                onChange={(countries) => set({ countries })}
              />
            </div>
          </Part>

          <Part title="When" hint="In your own time zone. Empty means no limit.">
            <div className="grid gap-3.5 sm:grid-cols-2">
              {(
                [
                  ['from', 'Can be taken from'],
                  ['to', 'Can be taken until'],
                  ['useFrom', 'Can be used at the shop from'],
                  ['useTo', 'Can be used at the shop until'],
                ] as const
              ).map(([k, label]) => (
                <Field key={k} label={label} optional>
                  <input
                    className={input}
                    type="datetime-local"
                    value={toBox(v[k])}
                    onChange={(e) => set({ [k]: fromBox(e.target.value) })}
                  />
                </Field>
              ))}
              <Field label="Days to use it" optional hint="Counted from the day the member gets it">
                <Num
                  value={v.validDays ?? null}
                  none={null}
                  min={1}
                  placeholder="No last day"
                  onChange={(validDays) => set({ validDays })}
                />
              </Field>
              <Switch
                on={!!v.teaser}
                onChange={(teaser) => set({ teaser })}
                label="Show as “Coming soon”"
                hint="Members see it before it opens"
              />
            </div>
          </Part>

          <Part title="More">
            <div className="grid gap-3 sm:grid-cols-2">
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
                hint="Can only be won, not taken for SampCoins"
              />
              <Switch
                on={!!v.affiliate}
                onChange={(affiliate) => set({ affiliate })}
                label="Affiliate"
                hint="We may earn something: this is written beside the button"
              />
            </div>
          </Part>

          <Part title="Tell the members" hint="One notification to those it is for, once, when it opens">
            {told ? (
              <p className="text-[13px] text-fg-2">
                {(reward?.told ?? 0).toLocaleString('en-IN')} members were told about it already.
              </p>
            ) : v.prizeOnly ? (
              <p className="text-[13px] text-fg-3">A prize is not announced.</p>
            ) : (
              <>
                <Switch
                  on={!!v.notify?.on}
                  disabled={!canTell && !v.notify?.on}
                  onChange={(on) => set({ notify: { title: '', text: '', ...v.notify, on } })}
                  label="Send a notification when it opens"
                  hint={
                    canTell
                      ? 'Members who switched such news off get none. It can’t be taken back.'
                      : 'You need the right to send it'
                  }
                />
                {v.notify?.on ? (
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Field label="Title" optional>
                      <input
                        className={input}
                        maxLength={60}
                        placeholder="Rewards & Benefits"
                        value={v.notify.title}
                        onChange={(e) => set({ notify: { ...v.notify!, title: e.target.value } })}
                      />
                    </Field>
                    <Field label="Words" optional hint="{reward} becomes the title of the reward">
                      <input
                        className={input}
                        maxLength={180}
                        placeholder={desk.settings.texts.fresh}
                        value={v.notify.text}
                        onChange={(e) => set({ notify: { ...v.notify!, text: e.target.value } })}
                      />
                    </Field>
                  </div>
                ) : null}
              </>
            )}
          </Part>
        </div>

        <aside className="grid gap-3 lg:sticky lg:top-0">
          <OfferPreview
            points={v.points}
            look={{
              title: v.title.trim(),
              offer,
              percent: v.percent ?? null,
              minSpend: v.minSpend ?? null,
              maxOff: v.maxOff ?? null,
              currency,
              worth: v.worth ?? null,
              art: v.art ?? 'gift',
              colors: v.colors ?? BENEFIT_ART_COLORS.gift,
              pictureId: v.pictureId ?? null,
              tag: v.tag ?? 'none',
              brand,
            }}
          />
          <dl className="grid gap-1 rounded-2xl border border-border p-3.5 text-[12.5px]">
            {(
              [
                ['For', audienceWords(v.audience, desk)],
                [
                  'Each person',
                  v.perPerson ? `${v.perPerson} time${v.perPerson === 1 ? '' : 's'}` : 'No limit',
                ],
                [
                  'Notification',
                  told ? 'Sent' : v.notify?.on && !v.prizeOnly ? 'One, when it opens' : 'None',
                ],
              ] as const
            ).map(([k, words]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-fg-3">{k}</dt>
                <dd className="text-right font-medium">{words}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      <FormEnd
        onClose={onClose}
        onSave={() => save(true)}
        pending={pending}
        ready={ready}
        label={later ? 'Schedule' : reward?.on ? 'Save' : 'Publish now'}
      >
        <button
          type="button"
          className={btn.secondary}
          disabled={pending || !ready}
          onClick={() => save(false)}
        >
          {reward?.publishedAt ? 'Save, and pause' : 'Save as draft'}
        </button>
        {!reward && v.delivery === 'codes' ? (
          <span className="self-center text-[12.5px] text-fg-3">Next you add the codes.</span>
        ) : null}
      </FormEnd>
    </SmallModal>
  );
}

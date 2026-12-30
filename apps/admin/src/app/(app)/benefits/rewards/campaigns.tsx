'use client';

import { useState } from 'react';
import type { BenefitAdminCampaign, SaveBenefitCampaign } from '@madp/contracts';
import { dropBenefitAction, saveBenefitCampaignAction } from '@/app/benefit-actions';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Card, CardHeader, EmptyState, btn, fmt, fmtDate, input } from '@/components/ui';
import {
  ArtPick,
  Colours,
  Field,
  FormEnd,
  PictureField,
  RewardState,
  fromBox,
  toBox,
  useDo,
  type Can,
} from '../lib';
import { Art } from '../look';

const valuesOf = (c: BenefitAdminCampaign): SaveBenefitCampaign => ({
  title: c.title,
  description: c.description,
  colors: c.colors,
  art: c.art,
  pictureId: c.pictureId,
  from: c.from,
  to: c.to,
  on: c.on,
});

/** The banner members see on top of their Rewards. */
const Banner = ({ c }: { c: Pick<BenefitAdminCampaign, 'title' | 'description' | 'colors' | 'art'> }) => (
  <div
    className="relative h-32 overflow-hidden rounded-2xl text-white shadow-soft"
    style={{ background: `linear-gradient(120deg, ${c.colors[0]}, ${c.colors[1]})` }}
  >
    <Art art={c.art} className="absolute -bottom-3 right-2 w-32 drop-shadow-[0_8px_7px_#0005]" />
    <span className="absolute left-4 top-4 max-w-[62%]">
      <b className="line-clamp-2 text-[20px] font-black leading-tight">{c.title || 'Title'}</b>
      <span className="mt-1 line-clamp-2 text-[12.5px]">{c.description}</span>
    </span>
  </div>
);

export function Campaigns({ rows, can }: { rows: BenefitAdminCampaign[]; can: Can }) {
  const [edit, setEdit] = useState<BenefitAdminCampaign | 'new' | null>(null);
  const { pending, run } = useDo();
  return (
    <Card>
      <CardHeader
        title="Campaigns"
        hint="New Year, a festival, a weekend: rewards and wheels under one banner. Pausing one pauses everything in it; what members have stays theirs."
        action={
          can.create ? (
            <button type="button" className={btn.primary} onClick={() => setEdit('new')}>
              Add a campaign
            </button>
          ) : null
        }
      />
      {rows.length ? (
        <ul className="grid gap-4 px-5 py-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <li
              key={c.campaignId}
              className="grid content-start gap-2.5 rounded-3xl border border-border p-3"
            >
              <Banner c={c} />
              <div className="flex items-center gap-2 px-1 text-[13px]">
                <RewardState state={c.state} />
                <span className="text-fg-3">
                  {fmt(c.rewards)} {c.rewards === 1 ? 'reward' : 'rewards'} · {fmt(c.games)} wheels and cards
                </span>
                <span className="ml-auto">
                  <Toggle
                    size="sm"
                    on={c.on}
                    readOnly={!can.edit}
                    disabled={pending}
                    label={`${c.title} is on`}
                    onClick={() =>
                      run(
                        () => saveBenefitCampaignAction(c.campaignId, { ...valuesOf(c), on: !c.on }),
                        c.on ? `${c.title} is paused, with everything in it` : `${c.title} is on`,
                      )
                    }
                  />
                </span>
              </div>
              <div className="flex items-center px-1 text-[12.5px] text-fg-3">
                {c.from || c.to
                  ? `${c.from ? fmtDate(c.from) : 'Now'} to ${c.to ? fmtDate(c.to) : 'open end'}`
                  : 'No dates'}
                {can.edit ? (
                  <button type="button" className={`${btn.ghost} ml-auto`} onClick={() => setEdit(c)}>
                    Change<span className="sr-only"> {c.title}</span>
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No campaigns yet">
          Make one, then choose it in a reward or a wheel. Rewards work without a campaign too.
        </EmptyState>
      )}
      {edit ? (
        <CampaignForm
          key={edit === 'new' ? 'new' : edit.campaignId}
          campaign={edit === 'new' ? null : edit}
          can={can}
          onClose={() => setEdit(null)}
        />
      ) : null}
    </Card>
  );
}

function CampaignForm({
  campaign,
  can,
  onClose,
}: {
  campaign: BenefitAdminCampaign | null;
  can: Can;
  onClose: () => void;
}) {
  const { pending, run } = useDo();
  const [v, setV] = useState(() =>
    campaign
      ? valuesOf(campaign)
      : ({
          title: '',
          description: '',
          colors: ['#6B21C8', '#E5195F'],
          art: 'gift',
          on: false,
        } as SaveBenefitCampaign),
  );
  const set = (x: Partial<SaveBenefitCampaign>) => setV((o) => ({ ...o, ...x }));
  const save = (on: boolean) =>
    run(
      () =>
        saveBenefitCampaignAction(campaign?.campaignId ?? null, {
          ...v,
          title: v.title.trim(),
          description: v.description?.trim(),
          on,
        }),
      'Saved',
      onClose,
    );
  const ready = v.title.trim().length >= 2;
  return (
    <SmallModal wide title={campaign ? `Change ${campaign.title}` : 'Add a campaign'} onClose={onClose}>
      <div className="grid gap-4">
        <Banner
          c={{
            title: v.title,
            description: v.description ?? '',
            colors: v.colors ?? ['#6B21C8', '#E5195F'],
            art: v.art ?? 'gift',
          }}
        />
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Title" must>
            <input
              className={input}
              maxLength={60}
              placeholder="New Year rewards"
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="One line under it" optional>
            <input
              className={input}
              maxLength={200}
              value={v.description ?? ''}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <Field label="Starts" optional hint="In your own time zone">
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.from)}
              onChange={(e) => set({ from: fromBox(e.target.value) })}
            />
          </Field>
          <Field label="Ends" optional>
            <input
              className={input}
              type="datetime-local"
              value={toBox(v.to)}
              onChange={(e) => set({ to: fromBox(e.target.value) })}
            />
          </Field>
          <div className="grid content-start gap-1 text-[13px]">
            <span className="font-medium">Colours</span>
            <Colours value={v.colors ?? ['#6B21C8', '#E5195F']} onChange={(colors) => set({ colors })} />
          </div>
          <PictureField
            label="Picture"
            value={v.pictureId ?? null}
            onChange={(pictureId) => set({ pictureId })}
          />
        </div>
        <ArtPick value={v.art ?? 'gift'} onChange={(art) => art && set({ art })} />
      </div>
      <FormEnd
        onClose={onClose}
        onSave={() => save(true)}
        pending={pending}
        ready={ready}
        label={campaign?.on ? 'Save' : 'Save and switch on'}
      >
        <button
          type="button"
          className={btn.secondary}
          disabled={pending || !ready}
          onClick={() => save(false)}
        >
          {campaign?.on ? 'Save, and pause' : 'Save, switched off'}
        </button>
        {campaign && can.delete && !campaign.rewards && !campaign.games ? (
          <button
            type="button"
            className={`${btn.secondary} text-danger`}
            disabled={pending}
            onClick={() =>
              run(
                () => dropBenefitAction('campaigns', campaign.campaignId),
                `${campaign.title} is deleted`,
                onClose,
              )
            }
          >
            Delete
          </button>
        ) : null}
      </FormEnd>
    </SmallModal>
  );
}

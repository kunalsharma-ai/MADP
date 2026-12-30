'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import {
  BENEFIT_DELIVERY_LABELS,
  BENEFIT_OFFER_LABELS,
  offerBig,
  type BenefitAdminReward,
  type BenefitDesk,
  type BenefitRewardState,
} from '@madp/contracts';
import { orderBenefitsAction, saveBenefitRewardAction, stepBenefitAction } from '@/app/benefit-actions';
import { Flag, countryName } from '@/components/country';
import { DownloadMenu } from '@/components/files';
import { SmallModal } from '@/components/small-modal';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, Table, btn, fmt, fmtDate, input, pill } from '@/components/ui';
import { RewardState, STATE_LABEL, audienceWords, useDo, type Can } from '../lib';
import { OfferCard } from '../look';
import { Codes } from './codes';
import { RewardForm, valuesOf } from './reward-form';

const SHOW = ['all', 'live', 'scheduled', 'draft', 'off', 'out', 'ended', 'archived'] as const;

export function Rewards({ desk, can, openNew }: { desk: BenefitDesk; can: Can; openNew: boolean }) {
  const [show, setShow] = useState<(typeof SHOW)[number]>('all');
  const [word, setWord] = useState('');
  const [edit, setEdit] = useState<BenefitAdminReward | 'new' | null>(openNew ? 'new' : null);
  const [codesOf, setCodesOf] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ r: BenefitAdminReward; what: 'archive' | 'tell' } | null>(null);
  const { pending, run } = useDo();
  const n = useMemo(() => {
    const m = new Map<BenefitRewardState, number>();
    for (const r of desk.rewards) m.set(r.state, (m.get(r.state) ?? 0) + 1);
    return m;
  }, [desk.rewards]);
  const all = desk.rewards.filter((r) => r.state !== 'archived');
  const w = word.trim().toLowerCase();
  const rows = (show === 'all' ? all : desk.rewards.filter((r) => r.state === show)).filter((r) =>
    `${r.title} ${r.brandName ?? ''} ${r.categoryName}`.toLowerCase().includes(w),
  );
  const move = (r: BenefitAdminReward, by: number) => {
    const ids = all.map((x) => x.rewardId);
    const i = ids.indexOf(r.rewardId);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    run(() => orderBenefitsAction('reward', ids), 'Moved');
  };
  const coded = desk.rewards.find((r) => r.rewardId === codesOf);
  return (
    <Card>
      <CardHeader
        title="Rewards"
        hint="In the order members see them"
        action={
          <span className="flex flex-wrap items-center gap-2">
            <DownloadMenu
              screen="benefit_stats"
              title="Rewards"
              columns={[
                { key: 'title', label: 'Reward' },
                { key: 'brand', label: 'Brand' },
                { key: 'category', label: 'Category' },
                { key: 'offer', label: 'Kind' },
                { key: 'delivery', label: 'Delivered as' },
                { key: 'worth', label: 'Worth' },
                { key: 'points', label: 'SampCoins', type: 'number' },
                { key: 'left', label: 'Left', type: 'number' },
                { key: 'given', label: 'Issued', type: 'number' },
                { key: 'viewed', label: 'Viewed', type: 'number' },
                { key: 'used', label: 'Marked as used', type: 'number' },
                { key: 'confirmed', label: 'Used at the shop', type: 'number' },
                { key: 'audience', label: 'For' },
                { key: 'state', label: 'State' },
                { key: 'to', label: 'Until', type: 'date' },
              ]}
              rows={rows.map((r) => ({
                title: r.title,
                brand: r.brandName,
                category: r.categoryName,
                offer: BENEFIT_OFFER_LABELS[r.offer ?? 'deal'],
                delivery: BENEFIT_DELIVERY_LABELS[r.delivery],
                worth: offerBig({ offer: r.offer ?? 'deal', percent: r.percent ?? null }, r.worth),
                points: r.points,
                left: r.stockNow.left,
                given: r.stockNow.issued,
                viewed: r.stockNow.viewed,
                used: r.stockNow.used,
                confirmed: r.stockNow.confirmed,
                audience: audienceWords(r.audience, desk),
                state: STATE_LABEL[r.state],
                to: r.to ?? null,
              }))}
            />
            {can.create ? (
              <button type="button" className={btn.primary} onClick={() => setEdit('new')}>
                New gift card or voucher
              </button>
            ) : null}
          </span>
        }
      />
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        {SHOW.map((s) => (
          <button
            key={s}
            type="button"
            className={pill(show === s)}
            aria-pressed={show === s}
            onClick={() => setShow(s)}
          >
            {s === 'all' ? 'All' : STATE_LABEL[s]}{' '}
            <span className="num opacity-80">{s === 'all' ? all.length : (n.get(s) ?? 0)}</span>
          </button>
        ))}
        <input
          className={`${input} ml-auto max-w-60`}
          type="search"
          aria-label="Search a reward or a brand"
          placeholder="Search a reward or a brand"
          value={word}
          onChange={(e) => setWord(e.target.value)}
        />
      </div>
      {rows.length ? (
        <Table head={['Reward', 'SampCoins', 'Stock', 'For', 'State', 'On', '']}>
          {rows.map((r) => {
            const place = all.indexOf(r);
            return (
              <tr key={r.rewardId}>
                <td className="px-5 py-2.5">
                  <span className="flex items-center gap-3">
                    <span className="w-24 shrink-0">
                      <OfferCard
                        small
                        look={{
                          title: r.title,
                          offer: r.offer ?? 'deal',
                          percent: r.percent ?? null,
                          minSpend: null,
                          maxOff: null,
                          currency: r.currency ?? 'INR',
                          worth: r.worth ?? null,
                          art: r.art ?? 'gift',
                          colors: r.colors ?? ['#FF4F7B', '#8D1168'],
                          pictureId: r.pictureId ?? null,
                          tag: 'none',
                          brand: null,
                        }}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5 font-medium">
                        {r.title}
                        {r.featured ? <Badge tone="accent">Featured</Badge> : null}
                        {r.prizeOnly ? <Badge>Prize only</Badge> : null}
                        {r.affiliate ? <Badge>Affiliate</Badge> : null}
                      </span>
                      <span className="text-fg-3">
                        {[
                          r.brandName,
                          r.categoryName,
                          BENEFIT_OFFER_LABELS[r.offer ?? 'deal'],
                          BENEFIT_DELIVERY_LABELS[r.delivery],
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="num px-5 py-2.5 font-semibold">{r.points ? fmt(r.points) : 'Free'}</td>
                <td className="px-5 py-2.5">
                  <span className={r.stockNow.left === 0 ? 'font-semibold text-danger' : undefined}>
                    {r.stockNow.left === null ? 'No limit' : `${fmt(r.stockNow.left)} left`}
                  </span>
                  <span className="block text-[12px] text-fg-3">
                    {fmt(r.stockNow.issued)} issued · {fmt(r.stockNow.viewed)} viewed ·{' '}
                    {fmt(r.stockNow.confirmed)} used at the shop
                    {r.stockNow.reserved ? ` · ${fmt(r.stockNow.reserved)} reserved` : ''}
                    {r.stockNow.expired ? ` · ${fmt(r.stockNow.expired)} ran out unused` : ''}
                  </span>
                </td>
                <td className="px-5 py-2.5">
                  <span className="block max-w-44">{audienceWords(r.audience, desk)}</span>
                  {r.countries?.length ? (
                    <span className="flex flex-wrap gap-1" title={r.countries.map(countryName).join(', ')}>
                      {r.countries.slice(0, 6).map((c) => (
                        <Flag key={c} code={c} />
                      ))}
                      {r.countries.length > 6 ? `+${r.countries.length - 6}` : null}
                      <span className="sr-only">{r.countries.map(countryName).join(', ')}</span>
                    </span>
                  ) : (
                    <span className="text-fg-3">Everywhere</span>
                  )}
                </td>
                <td className="px-5 py-2.5">
                  <RewardState state={r.state} />
                  {r.state === 'scheduled' ? (
                    <span className="block text-[12px] text-fg-3">from {fmtDate(r.from)}</span>
                  ) : r.to ? (
                    <span className="block text-[12px] text-fg-3">until {fmtDate(r.to)}</span>
                  ) : null}
                </td>
                <td className="px-5 py-2.5">
                  {r.archivedAt ? null : (
                    <Toggle
                      size="sm"
                      on={!!r.on}
                      readOnly={!can.edit}
                      disabled={pending}
                      label={`${r.title} is on`}
                      onClick={() =>
                        run(
                          () => saveBenefitRewardAction(r.rewardId, { ...valuesOf(r), on: !r.on }),
                          r.on
                            ? `${r.title} is paused. What members have stays theirs.`
                            : `${r.title} is published`,
                        )
                      }
                    />
                  )}
                </td>
                <td className="px-5 py-2.5">
                  <span className="flex flex-wrap justify-end gap-1">
                    {can.edit && show === 'all' && !w ? (
                      <>
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending || place < 1}
                          aria-label={`Move ${r.title} up`}
                          onClick={() => move(r, -1)}
                        >
                          <ArrowUp className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending || place === all.length - 1}
                          aria-label={`Move ${r.title} down`}
                          onClick={() => move(r, 1)}
                        >
                          <ArrowDown className="size-4" aria-hidden />
                        </button>
                      </>
                    ) : null}
                    {r.delivery === 'codes' ? (
                      <button type="button" className={btn.ghost} onClick={() => setCodesOf(r.rewardId)}>
                        Codes<span className="sr-only"> of {r.title}</span>
                      </button>
                    ) : null}
                    {can.manage && r.state === 'live' && !r.prizeOnly && r.told == null && !r.notify?.on ? (
                      <button type="button" className={btn.ghost} onClick={() => setAsk({ r, what: 'tell' })}>
                        Tell members<span className="sr-only"> about {r.title}</span>
                      </button>
                    ) : null}
                    {r.archivedAt ? (
                      can.delete ? (
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() =>
                            run(
                              () => stepBenefitAction('rewards', r.rewardId, 'restore'),
                              `${r.title} is back, switched off`,
                            )
                          }
                        >
                          Restore<span className="sr-only"> {r.title}</span>
                        </button>
                      ) : null
                    ) : (
                      <>
                        {can.edit ? (
                          <button type="button" className={btn.ghost} onClick={() => setEdit(r)}>
                            Change<span className="sr-only"> {r.title}</span>
                          </button>
                        ) : null}
                        {can.delete ? (
                          <button
                            type="button"
                            className={btn.ghost}
                            onClick={() => setAsk({ r, what: 'archive' })}
                          >
                            Archive<span className="sr-only"> {r.title}</span>
                          </button>
                        ) : null}
                      </>
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <EmptyState title={desk.rewards.length ? 'Nothing here' : 'No rewards yet'}>
          {desk.rewards.length
            ? 'Choose another filter or word.'
            : 'Add your first voucher or offer. Members see it only when it is on and the section is open in Reward settings.'}
        </EmptyState>
      )}
      {edit ? (
        <RewardForm
          key={edit === 'new' ? 'new' : edit.rewardId}
          reward={edit === 'new' ? null : edit}
          desk={desk}
          canTell={can.manage}
          onClose={() => setEdit(null)}
          onCodes={(id) => {
            setEdit(null);
            setCodesOf(id);
          }}
        />
      ) : null}
      {coded ? <Codes reward={coded} can={can} onClose={() => setCodesOf(null)} /> : null}
      {ask ? (
        <SmallModal
          title={ask.what === 'tell' ? `Tell members about ${ask.r.title}?` : `Archive ${ask.r.title}?`}
          onClose={() => setAsk(null)}
        >
          <p className="text-[13.5px] text-fg-2">
            {ask.what === 'tell'
              ? `${audienceWords(ask.r.audience, desk)}${ask.r.countries?.length ? ` in ${ask.r.countries.map(countryName).join(', ')}` : ''}: each gets one notification, except those who switched such news off. This can be done once for each reward and can’t be taken back.`
              : 'It leaves the shop, the scratch cards and the wheels at once. People who have it keep it. You can restore it later.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btn.secondary} onClick={() => setAsk(null)}>
              Not now
            </button>
            <button
              type="button"
              className={btn.primary}
              disabled={pending}
              onClick={() =>
                run(
                  () => stepBenefitAction('rewards', ask.r.rewardId, ask.what),
                  ask.what === 'tell' ? 'Members are being told' : `${ask.r.title} is archived`,
                  () => setAsk(null),
                )
              }
            >
              {ask.what === 'tell' ? 'Yes, tell them' : 'Archive'}
            </button>
          </div>
        </SmallModal>
      ) : null}
    </Card>
  );
}

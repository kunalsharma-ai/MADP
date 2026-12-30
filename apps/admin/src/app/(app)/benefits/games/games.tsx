'use client';

import { useState } from 'react';
import { partArt, partWins, type BenefitAdminGame, type BenefitDesk } from '@madp/contracts';
import { saveBenefitGameAction, stepBenefitAction } from '@/app/benefit-actions';
import { DownloadMenu } from '@/components/files';
import { Toggle } from '@/components/toggle';
import { Badge, Card, CardHeader, EmptyState, btn, fmt, fmtDate } from '@/components/ui';
import { RewardState, STATE_LABEL, audienceWords, useDo, type Can } from '../lib';
import { GameForm, gameValues } from './game-form';
import { Wheel } from '../look';

/** When a member gets a turn, in one line. */
function turnWords(g: BenefitAdminGame): string {
  const every = { day: 'day', week: 'week', month: 'month' }[g.every ?? 'day'];
  const base = {
    milestone: `A turn ${g.again ? 'for every' : 'once at'} ${fmt(g.points)} points earned. No points are taken.`,
    points: `One turn costs ${fmt(g.points)} points`,
    free: `One free turn every ${every}`,
    activity: `One turn on a day with ${fmt(g.needs)} finished activities`,
    campaign: `${fmt(g.bonus)} free turns for everybody, once`,
  }[g.turn ?? 'milestone'];
  return g.bonus && g.turn !== 'campaign' ? `${base}, and ${fmt(g.bonus)} bonus turns once` : base;
}

export function Games({ desk, can }: { desk: BenefitDesk; can: Can }) {
  const [edit, setEdit] = useState<BenefitAdminGame | 'scratch' | 'wheel' | null>(null);
  const [old, setOld] = useState(false);
  const { pending, run } = useDo();
  const rows = desk.games.filter((g) => !!g.archivedAt === old);
  /** Why a prize can't come up now. */
  const why = (rewardId: string) => {
    const r = desk.rewards.find((x) => x.rewardId === rewardId);
    return !r || r.state === 'live' ? null : `prize: ${STATE_LABEL[r.state].toLowerCase()}`;
  };
  const gone = desk.games.filter((g) => g.archivedAt).length;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        {gone ? (
          <button type="button" className={`${btn.ghost} mr-auto`} onClick={() => setOld(!old)}>
            {old ? 'Back to the open ones' : `Archived (${gone})`}
          </button>
        ) : null}
        <DownloadMenu
          screen="benefit_stats"
          title="Scratch cards and wheels"
          columns={[
            { key: 'title', label: 'Campaign' },
            { key: 'kind', label: 'Kind' },
            { key: 'state', label: 'State' },
            { key: 'part', label: 'Result' },
            { key: 'reward', label: 'Reward' },
            { key: 'percent', label: 'Chance now, %', type: 'number' },
            { key: 'won', label: 'Came up', type: 'number' },
            { key: 'most', label: 'At most', type: 'number' },
            { key: 'plays', label: 'Turns', type: 'number' },
            { key: 'people', label: 'People', type: 'number' },
          ]}
          rows={rows.flatMap((g) =>
            g.parts.map((p) => ({
              title: g.title,
              kind: g.kind === 'wheel' ? 'Wheel' : 'Scratch card',
              state: STATE_LABEL[g.state],
              part: p.label,
              reward: p.rewardTitle,
              percent: p.percent,
              won: p.won,
              most: p.most,
              plays: g.plays,
              people: g.people,
            })),
          )}
        />
        {can.create ? (
          <>
            <button type="button" className={btn.secondary} onClick={() => setEdit('scratch')}>
              Add a scratch card
            </button>
            <button type="button" className={btn.primary} onClick={() => setEdit('wheel')}>
              Add a wheel
            </button>
          </>
        ) : null}
      </div>
      {rows.length ? (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {rows.map((g) => (
            <Card key={g.gameId}>
              <CardHeader
                title={`${g.emoji} ${g.title}`}
                hint={turnWords(g)}
                action={
                  <span className="flex items-center gap-2">
                    <RewardState state={g.state} />
                    {g.archivedAt ? null : (
                      <Toggle
                        size="sm"
                        on={!!g.on}
                        readOnly={!can.edit}
                        disabled={pending}
                        label={`${g.title} is on`}
                        onClick={() =>
                          run(
                            () => saveBenefitGameAction(g.gameId, { ...gameValues(g), on: !g.on }),
                            g.on ? `${g.title} is off` : `${g.title} is on`,
                          )
                        }
                      />
                    )}
                  </span>
                }
              />
              <div className="flex flex-wrap items-start gap-5 px-5 py-4">
                {g.kind === 'wheel' ? (
                  <Wheel
                    size={170}
                    parts={g.parts
                      .filter((p) => p.on)
                      .map((p) => ({
                        label: p.label,
                        color: p.color ?? '#4F46E5',
                        art: partArt({
                          art: p.art ?? null,
                          points: p.points ?? 0,
                          prize: partWins({ rewardId: p.rewardId ?? null, points: p.points }),
                        }),
                        picture: p.pictureId ? `/benefits/picture/${p.pictureId}` : null,
                      }))}
                  />
                ) : (
                  <div
                    aria-hidden
                    className="grid h-[150px] w-[210px] place-items-center rounded-2xl text-5xl shadow-soft"
                    style={{ background: `linear-gradient(135deg, ${g.colors?.[0]}, ${g.colors?.[1]})` }}
                  >
                    {g.emoji}
                  </div>
                )}
                <ul className="min-w-56 flex-1 space-y-1.5 text-[13px]">
                  {g.parts.map((p) => (
                    <li key={p.id} className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className="size-3 shrink-0 rounded-full"
                        style={{ background: p.color }}
                      />
                      <span className={`min-w-0 flex-1 truncate ${p.on ? '' : 'text-fg-3 line-through'}`}>
                        {p.label}
                        {p.rewardId && why(p.rewardId) ? (
                          <span className="ml-1.5 text-danger">{why(p.rewardId)}</span>
                        ) : null}
                      </span>
                      <span className="num text-fg-3">
                        {fmt(p.won)}
                        {p.most ? ` of ${fmt(p.most)}` : '×'}
                      </span>
                      <span className="num w-14 text-right font-semibold">{p.percent}%</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-5 py-3 text-[12.5px] text-fg-2">
                <span>
                  <strong className="num">{fmt(g.plays)}</strong> turns
                </span>
                <span>
                  <strong className="num">{fmt(g.people)}</strong> people
                </span>
                <span>
                  <strong className="num">{fmt(g.wins)}</strong> won something
                </span>
                <span>For: {audienceWords(g.audience, desk)}</span>
                {g.to ? <Badge>until {fmtDate(g.to)}</Badge> : null}
                <span className="ml-auto flex gap-1">
                  {g.archivedAt ? (
                    can.delete ? (
                      <button
                        type="button"
                        className={btn.ghost}
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => stepBenefitAction('games', g.gameId, 'restore'),
                            `${g.title} is back, switched off`,
                          )
                        }
                      >
                        Restore
                      </button>
                    ) : null
                  ) : (
                    <>
                      {can.edit ? (
                        <button type="button" className={btn.ghost} onClick={() => setEdit(g)}>
                          Change<span className="sr-only"> {g.title}</span>
                        </button>
                      ) : null}
                      {can.delete ? (
                        <button
                          type="button"
                          className={btn.ghost}
                          disabled={pending}
                          onClick={() =>
                            run(
                              () => stepBenefitAction('games', g.gameId, 'archive'),
                              `${g.title} is archived. You find it under Archived.`,
                            )
                          }
                        >
                          Archive<span className="sr-only"> {g.title}</span>
                        </button>
                      ) : null}
                    </>
                  )}
                </span>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title={old ? 'Nothing archived' : 'No scratch cards or wheels yet'}>
            First add the prizes under Vouchers & offers as “Prize only”, then make a card or a wheel with
            them.
          </EmptyState>
        </Card>
      )}
      {edit ? (
        <GameForm
          game={typeof edit === 'string' ? null : edit}
          kind={typeof edit === 'string' ? edit : edit.kind}
          desk={desk}
          onClose={() => setEdit(null)}
        />
      ) : null}
    </>
  );
}

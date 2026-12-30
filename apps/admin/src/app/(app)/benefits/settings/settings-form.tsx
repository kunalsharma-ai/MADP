'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  CONNECT_COUNTRIES,
  type BenefitDesk,
  type BenefitEarning,
  type BenefitSettings,
} from '@madp/contracts';
import {
  benefitConversionsAction,
  saveBenefitEarningAction,
  saveBenefitSettingsAction,
} from '@/app/benefit-actions';
import { countryName } from '@/components/country';
import { Badge, Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { CountryPick, Field, Num, Switch, useDo } from '../lib';

const TEXTS: Record<keyof BenefitSettings['texts'], string> = {
  ready: 'A reward is ready',
  waiting: 'A request is being checked',
  failed: 'Could not be delivered, points are back',
  won: 'Won with a card or a wheel',
  expiring: 'Runs out soon',
  fresh: 'New reward, sent only when you press “Tell members”',
};

/** One card of settings with a Save of its own, so that a half-typed change elsewhere never goes along. */
function Part<K extends keyof BenefitSettings>({
  id,
  title,
  hint,
  keys,
  saved,
  canEdit,
  ready = () => true,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  keys: readonly K[];
  saved: BenefitSettings;
  canEdit: boolean;
  ready?: (v: BenefitSettings) => boolean;
  children: (v: BenefitSettings, set: (x: Partial<Pick<BenefitSettings, K>>) => void) => React.ReactNode;
}) {
  const [draft, setDraft] = useState<Partial<BenefitSettings>>({});
  const { pending, run } = useDo();
  const v = { ...saved, ...draft };
  const changed = keys.some((k) => JSON.stringify(v[k]) !== JSON.stringify(saved[k]));
  return (
    <Card id={id} className="scroll-mt-24">
      <CardHeader title={title} hint={hint} />
      <fieldset disabled={!canEdit} className="grid gap-4 px-5 py-4">
        <legend className="sr-only">{title}</legend>
        {children(v, (x) => setDraft((o) => ({ ...o, ...x })))}
      </fieldset>
      {canEdit ? (
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          {changed ? (
            <button type="button" className={btn.ghost} onClick={() => setDraft({})}>
              Undo
            </button>
          ) : null}
          <button
            type="button"
            className={btn.primary}
            disabled={!changed || pending || !ready(v)}
            onClick={() =>
              run(
                () =>
                  saveBenefitSettingsAction(
                    Object.fromEntries(keys.filter((k) => k in draft).map((k) => [k, v[k]])),
                  ),
                `${title}: saved`,
                () => setDraft({}),
              )
            }
          >
            Save
          </button>
        </div>
      ) : null}
    </Card>
  );
}

const grid = 'grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3';

export function SettingsForm({
  desk,
  canEdit,
  canCount,
  partner,
}: {
  desk: BenefitDesk;
  canEdit: boolean;
  canCount: boolean;
  partner: string | null;
}) {
  const saved = desk.settings;
  const p = { saved, canEdit };
  return (
    <div className="grid gap-5">
      <Part
        {...p}
        id="open"
        title="Open or closed"
        hint={
          desk.startedAt
            ? `First opened on ${fmtDate(desk.startedAt)}`
            : 'Everything starts closed. Add rewards first, then open.'
        }
        keys={['enabled', 'redeem']}
      >
        {(v, set) => (
          <>
            <Switch
              on={v.enabled}
              disabled={!canEdit}
              onChange={(enabled) => set({ enabled })}
              label="Rewards & Benefits is open"
              hint="Off: nobody sees the section, and nothing can be taken"
            />
            <Switch
              on={v.redeem}
              disabled={!canEdit}
              onChange={(redeem) => set({ redeem })}
              label="Points can be used"
              hint="Off: members see the rewards and their wallet, but can’t take anything yet"
            />
          </>
        )}
      </Part>

      <Part
        {...p}
        id="chance"
        title="Scratch cards and wheels"
        hint="Closed until your lawyer has said yes for the countries you open"
        keys={['chance', 'chanceNote', 'chanceCountries', 'chanceClosed']}
        ready={(v) =>
          (!v.chance || (v.chanceNote.trim().length >= 5 && v.chanceCountries.length > 0)) &&
          v.chanceClosed.every((c) => c.place.trim().length >= 2)
        }
      >
        {(v, set) => (
          <>
            <Switch
              on={v.chance}
              disabled={!canEdit}
              onChange={(chance) => set({ chance })}
              label="Scratch cards and wheels are open"
              hint="Needs the lawyer’s yes and at least one country below"
            />
            <Field label="Who said yes, and when" hint="Kept in the audit log" must={v.chance}>
              <input
                className={input}
                maxLength={300}
                placeholder="Name of the lawyer, date, which countries"
                value={v.chanceNote}
                onChange={(e) => set({ chanceNote: e.target.value })}
              />
            </Field>
            <div className="grid gap-1 text-[13px]">
              <span className="font-medium">Countries where they are open</span>
              <CountryPick
                label="Add a country for scratch cards and wheels"
                none="None: closed everywhere"
                disabled={!canEdit}
                value={v.chanceCountries}
                onChange={(chanceCountries) => set({ chanceCountries })}
              />
            </div>
            <div className="grid gap-2">
              <span className="text-[13px] font-medium">Places in them that stay closed</span>
              <p className="text-[12px] text-fg-3">
                The panels send only the city, so list the cities of a state too. Members of that country also
                confirm once that they don’t live there.
              </p>
              {v.chanceClosed.map((c, i) => {
                const put = (x: Partial<typeof c>) =>
                  set({ chanceClosed: v.chanceClosed.map((o, j) => (j === i ? { ...o, ...x } : o)) });
                return (
                  <div key={i} className="grid items-center gap-2 sm:grid-cols-[11rem_11rem_1fr_auto]">
                    <select
                      className={input}
                      aria-label={`Country of closed place ${i + 1}`}
                      value={c.country}
                      onChange={(e) => put({ country: e.target.value })}
                    >
                      {[...CONNECT_COUNTRIES].map((x) => (
                        <option key={x} value={x}>
                          {countryName(x)}
                        </option>
                      ))}
                    </select>
                    <input
                      className={input}
                      aria-label={`Name of closed place ${i + 1}`}
                      placeholder="State or city"
                      value={c.place}
                      onChange={(e) => put({ place: e.target.value })}
                    />
                    <input
                      className={input}
                      aria-label={`Cities of closed place ${i + 1}, with commas`}
                      placeholder="Its cities, with commas"
                      defaultValue={c.cities.join(', ')}
                      onBlur={(e) =>
                        put({
                          cities: e.target.value
                            .split(',')
                            .map((x) => x.trim())
                            .filter((x) => x.length >= 2),
                        })
                      }
                    />
                    <button
                      type="button"
                      className={btn.ghost}
                      aria-label={`Remove ${c.place || 'closed place'}`}
                      onClick={() => set({ chanceClosed: v.chanceClosed.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className={`${btn.secondary} justify-self-start`}
                onClick={() =>
                  set({ chanceClosed: [...v.chanceClosed, { country: 'IN', place: '', cities: [] }] })
                }
              >
                <Plus className="size-4" aria-hidden /> Add a place
              </button>
            </div>
          </>
        )}
      </Part>

      <Part
        {...p}
        id="limits"
        title="Limits for one person"
        hint="0 means no limit. A reward can have limits of its own too."
        keys={['minBalance', 'maxPointsDay', 'maxPointsMonth', 'maxOrdersDay', 'minAccountDays']}
      >
        {(v, set) => (
          <div className={grid}>
            <Field label="Fewest points before anything can be taken">
              <Num value={v.minBalance} onChange={(n) => set({ minBalance: n ?? 0 })} />
            </Field>
            <Field label="Most points used in a day">
              <Num value={v.maxPointsDay} onChange={(n) => set({ maxPointsDay: n ?? 0 })} />
            </Field>
            <Field label="Most points used in a month">
              <Num value={v.maxPointsMonth} onChange={(n) => set({ maxPointsMonth: n ?? 0 })} />
            </Field>
            <Field label="Most rewards in a day">
              <Num value={v.maxOrdersDay} onChange={(n) => set({ maxOrdersDay: n ?? 0 })} />
            </Field>
            <Field label="Days an account must exist">
              <Num value={v.minAccountDays} max={365} onChange={(n) => set({ minAccountDays: n ?? 0 })} />
            </Field>
          </div>
        )}
      </Part>

      <Part
        {...p}
        id="points"
        title="Points"
        hint="SampConnect points only. The panels’ survey points are never touched."
        keys={['oldPoints', 'expireAfterDays']}
        ready={(v) => v.expireAfterDays === null || v.expireAfterDays >= 30}
      >
        {(v, set) => (
          <div className={grid}>
            <Field
              label="Points from before the opening that count"
              hint="At most so many for each person; the rest stays in the history"
            >
              <Num value={v.oldPoints} onChange={(n) => set({ oldPoints: n ?? 0 })} />
            </Field>
            <Field label="Unused points run out after so many days" hint="Empty: never. At least 30.">
              <Num
                value={v.expireAfterDays}
                none={null}
                min={30}
                max={3650}
                placeholder="Never"
                onChange={(expireAfterDays) => set({ expireAfterDays })}
              />
            </Field>
          </div>
        )}
      </Part>

      <Earning earning={desk.earning} canEdit={canEdit} />

      <Part
        {...p}
        id="review"
        title="Safety checks"
        hint="A request that matches waits under Requests for your yes. 0 switches a check off."
        keys={['reviewFrom', 'reviewSameAddress', 'reviewOtherCountry']}
      >
        {(v, set) => (
          <>
            <div className={grid}>
              <Field label="Rewards that cost at least so many points">
                <Num value={v.reviewFrom} onChange={(n) => set({ reviewFrom: n ?? 0 })} />
              </Field>
              <Field label="More than so many people from one address in a day">
                <Num
                  value={v.reviewSameAddress}
                  max={100}
                  onChange={(n) => set({ reviewSameAddress: n ?? 0 })}
                />
              </Field>
            </div>
            <Switch
              on={v.reviewOtherCountry}
              disabled={!canEdit}
              onChange={(reviewOtherCountry) => set({ reviewOtherCountry })}
              label="Somebody comes in from another country than their profile says"
            />
          </>
        )}
      </Part>

      <Part
        {...p}
        id="notices"
        title="Notices"
        hint="{reward}, {points} and {days} are filled in. Members choose in SampConnect whether offers may be sent."
        keys={['remindDays', 'lowStock', 'texts']}
      >
        {(v, set) => (
          <>
            <div className={grid}>
              <Field label="Remind so many days before a voucher runs out" hint="0: no reminder">
                <Num value={v.remindDays} max={60} onChange={(n) => set({ remindDays: n ?? 0 })} />
              </Field>
              <Field label="Call it low when so few are left" hint="Shown on the dashboard">
                <Num value={v.lowStock} onChange={(n) => set({ lowStock: n ?? 0 })} />
              </Field>
            </div>
            <div className="grid gap-3.5 lg:grid-cols-2">
              {(Object.keys(TEXTS) as (keyof typeof TEXTS)[]).map((k) => (
                <Field key={k} label={TEXTS[k]}>
                  <input
                    className={input}
                    maxLength={200}
                    value={v.texts[k]}
                    onChange={(e) => set({ texts: { ...v.texts, [k]: e.target.value } })}
                  />
                </Field>
              ))}
            </div>
          </>
        )}
      </Part>

      <Part
        {...p}
        id="terms"
        title="Terms"
        hint="Everybody agrees once before the first reward. When you change them, everybody is asked again."
        keys={['terms']}
        ready={(v) => v.terms.trim().length >= 20}
      >
        {(v, set) => (
          <Field label="Terms of Rewards & Benefits">
            <textarea
              className={input}
              rows={9}
              maxLength={8000}
              value={v.terms}
              onChange={(e) => set({ terms: e.target.value })}
            />
          </Field>
        )}
      </Part>

      {canEdit ? <Partner url={partner} canCount={canCount} /> : null}
    </div>
  );
}

const EARN: [keyof BenefitEarning, string, string?][] = [
  ['activitiesDay', 'Most points a day from activities', 'Between 10 and 10,000'],
  ['gamesDay', 'Most points a day from games', 'Between 10 and 100,000'],
  ['streakDay', 'Points for a day of a streak'],
  ['weeklyBonus', 'Extra after 7 days in a row'],
  ['monthlyBonus', 'Extra after 30 days in a row'],
];
function Earning({ earning, canEdit }: { earning: BenefitEarning; canEdit: boolean }) {
  const [v, setV] = useState(earning);
  const { pending, run } = useDo();
  const changed = JSON.stringify(v) !== JSON.stringify(earning);
  return (
    <Card id="earning" className="scroll-mt-24">
      <CardHeader
        title="How points are earned"
        hint="Works from the moment you save; points earned before stay"
      />
      <fieldset disabled={!canEdit} className={`${grid} px-5 py-4`}>
        <legend className="sr-only">How points are earned</legend>
        {EARN.map(([k, label, hint]) => (
          <Field key={k} label={label} hint={hint}>
            <Num value={v[k]} onChange={(n) => setV({ ...v, [k]: n ?? 0 })} />
          </Field>
        ))}
      </fieldset>
      {canEdit ? (
        <div className="flex justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            className={btn.primary}
            disabled={!changed || pending}
            onClick={() => run(() => saveBenefitEarningAction(v), 'How points are earned: saved')}
          >
            Save
          </button>
        </div>
      ) : null}
    </Card>
  );
}

/** What a partner needs to report purchases, and the way to add them by hand. */
function Partner({ url, canCount }: { url: string | null; canCount: boolean }) {
  const [text, setText] = useState('');
  const { pending, run } = useDo();
  const clicks = [...new Set(text.match(/\b[a-f0-9]{24}\b/g) ?? [])].slice(0, 5000);
  return (
    <Card id="partners" className="scroll-mt-24">
      <CardHeader
        title="Partner offers"
        hint="How a purchase after a click is counted. Members get no points for it and we show it as an affiliate link."
      />
      <div className="grid gap-4 px-5 py-4 text-[13px]">
        <div>
          <p className="font-medium">Address for the partner’s server</p>
          {url ? (
            <>
              <code className="mt-1 block break-all rounded-lg bg-surface-2 px-3 py-2 text-[12px]">
                {url}
              </code>
              <p className="mt-1 text-[12px] text-fg-3">
                The partner puts the number of the click in place of {'{click}'}. Give it only to partners:
                whoever has it can report purchases.
              </p>
            </>
          ) : (
            <Badge>SampConnect does not answer right now, or is too old for this</Badge>
          )}
        </div>
        <Field
          label="Or paste the clicks of a partner’s report"
          hint="Lines of a CSV are fine; numbers of clicks are found in it"
        >
          <textarea
            className={`${input} font-mono text-[12px]`}
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-end gap-3">
          <span className="text-fg-3">{clicks.length} found</span>
          <button
            type="button"
            className={btn.primary}
            disabled={!canCount || !clicks.length || pending}
            onClick={() =>
              run(
                () => benefitConversionsAction(clicks),
                'Counted. Clicks that were counted before are left out.',
                () => setText(''),
              )
            }
          >
            Count them
          </button>
        </div>
      </div>
    </Card>
  );
}

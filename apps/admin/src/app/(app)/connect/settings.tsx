'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  CONNECT_GAME_SECTIONS,
  CONNECT_RANKINGS,
  CONNECT_SECTIONS,
  readConnectCode,
  type ConnectLive,
  type ConnectOverview,
  type ConnectPanelView,
  type ConnectRanking,
  type ConnectRules,
  type ConnectSection,
} from '@madp/contracts';
import {
  autoAction,
  panelKeyAction,
  retryAction,
  runAction,
  saveConnectionAction,
  saveGamesAction,
  saveLiveAction,
  savePanelAction,
  saveRulesAction,
  saveSegmentAction,
} from '@/app/connect-actions';
import { Toggle, ToggleLabel } from '@/components/toggle';
import { Badge, Card, CardHeader, btn, fmt, fmtDate, input } from '@/components/ui';
import { AskReason, Chip, SaveBar, flip, useChange } from './parts';

const RANKINGS = Object.entries(CONNECT_RANKINGS) as [ConnectRanking, string][];
const SECTIONS = Object.entries(CONNECT_SECTIONS) as [ConnectSection, string][];
const OWN_SCREEN: readonly string[] = [...CONNECT_GAME_SECTIONS, 'live-now'];
const OTHER_SECTIONS = SECTIONS.filter(([k]) => !OWN_SCREEN.includes(k));
const GAME_HINT: Record<(typeof CONNECT_GAME_SECTIONS)[number], string> = {
  games: 'All games, alone or against somebody.',
  'brain-arena': 'Quizzes and brain training.',
  'streaks-rewards': 'Days in a row, SampCoins and badges.',
  rankings: 'The boards below, all at once.',
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function RunButtons({ failed, running }: { failed: number; running: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <AskReason
        label="Dry run"
        done="Counting. Nothing is written."
        disabled={running}
        work={(reason) => runAction('dry_run', reason)}
      />
      <AskReason
        primary
        label="Make the accounts"
        done="Started. The counts below follow."
        disabled={running}
        work={(reason) => runAction('provision', reason)}
      />
      {failed ? (
        <AskReason
          label={`Try ${fmt(failed)} failed again`}
          done="Started again"
          disabled={running}
          work={(reason) => retryAction(reason)}
        />
      ) : null}
    </div>
  );
}

export function AutoSwitch({ on }: { on: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Toggle on={on} readOnly label="New members get an account by themselves" />
      <ToggleLabel on={on} />
      <AskReason
        label={on ? 'Switch off' : 'Switch on'}
        done={on ? 'Off. New members wait.' : 'On. New members get their account within five minutes.'}
        work={(reason) => autoAction(!on, reason)}
      />
    </div>
  );
}

export function ConnectionForm({ view, ro }: { view: ConnectOverview['connection']; ro: boolean }) {
  const { pending, run } = useChange();
  const [code, setCode] = useState('');
  const [nameStyle, setNameStyle] = useState(view.nameStyle);
  const inside = code ? readConnectCode(code) : null;
  return (
    <Card>
      <CardHeader
        title="Connection to SampConnect"
        hint="One code connects everything: SampConnect, MADP and the panels. No server settings. The key inside it is kept encrypted and never shown."
        action={
          view.keySet ? (
            <Badge tone={view.reachable ? 'teal' : 'danger'}>
              {view.reachable ? 'Connected' : 'No answer'}
            </Badge>
          ) : (
            <Badge tone="neutral">Not connected</Badge>
          )
        }
      />
      <div className="grid gap-4 px-5 py-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          {view.keySet ? (
            <p className="text-[13px]">
              Connected to <span className="font-medium break-all">{view.baseUrl}</span>
            </p>
          ) : null}
          {ro ? null : (
            <>
              <ol className="list-decimal space-y-1 ps-5 text-[13px] text-fg-3">
                <li>In SampConnect’s Console open Connected apps and find the MADP card.</li>
                <li>Press {view.keySet ? 'New connection code' : 'Connect'} and copy the code.</li>
                <li>Paste it here and press {view.keySet ? 'Save' : 'Connect'}.</li>
              </ol>
              <label className="block text-[13px] font-medium">
                {view.keySet ? 'New code (only to replace the connection)' : 'Code from SampConnect'}
                <input
                  className={`${input} mt-1`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={code}
                  placeholder="scc1_…"
                  onChange={(e) => setCode(e.target.value.trim())}
                />
              </label>
              {inside ? (
                <p className="text-[12.5px] text-muted">
                  This code connects to <span className="break-all">{inside.baseUrl}</span>
                </p>
              ) : null}
            </>
          )}
        </div>
        <label className="block text-[13px] font-medium">
          Names in SampConnect
          <select
            className={`${input} mt-1`}
            disabled={ro}
            value={nameStyle}
            onChange={(e) => setNameStyle(e.target.value === 'full' ? 'full' : 'initial')}
          >
            <option value="full">First and last name, as on the panel (Asha Devi)</option>
            <option value="initial">First name and initial (Asha D.)</option>
          </select>
          <span className="mt-1 block text-[12.5px] font-normal text-muted">
            Photo, city and country come along. E-mail, phone, date of birth, health and survey answers never
            do. Members under 18 have no SampConnect.
          </span>
        </label>
        {view.problem ? <p className="text-[12.5px] text-danger md:col-span-2">{view.problem}</p> : null}
      </div>
      {ro ? null : (
        <SaveBar
          label={view.keySet ? 'Save' : 'Connect'}
          pending={pending}
          changed={view.keySet ? code !== '' || nameStyle !== view.nameStyle : code !== ''}
          problem={
            code && !inside
              ? 'This is not a SampConnect code for MADP. Copy it again in SampConnect’s Console.'
              : null
          }
          onSave={(reason, clear) =>
            run(
              () => saveConnectionAction({ nameStyle, reason, ...(code ? { code } : {}) }),
              code
                ? 'Connected. The panels are set up and still off: switch them on under Panels.'
                : 'Saved.',
              () => {
                setCode('');
                clear();
              },
            )
          }
        />
      )}
    </Card>
  );
}

export function RulesForm({ view, ro }: { view: ConnectRules; ro: boolean }) {
  const { pending, run } = useChange();
  const [d, setD] = useState(view);
  const set = (v: Partial<ConnectRules>) => setD((x) => ({ ...x, ...v }));
  const line = (key: 'enabled' | 'connectionRequests' | 'messaging', title: string, hint: string) => (
    <li className="flex items-center justify-between gap-4 px-5 py-3">
      <div>
        <p className="text-[13.5px] font-medium">{title}</p>
        <p className="text-xs text-fg-3">{hint}</p>
      </div>
      <Toggle
        on={d[key]}
        readOnly={ro}
        pending={d[key] !== view[key]}
        label={title}
        onClick={() => set({ [key]: !d[key] })}
      />
    </li>
  );
  const kb = Math.round(d.maxFileBytes / 1024);
  const problem =
    kb < 10 || kb > 1024
      ? 'The file limit is between 10 and 1024 KB.'
      : d.noticeDays < 1 || d.noticeDays > 90
        ? 'The notice lasts 1 to 90 days.'
        : null;
  return (
    <Card>
      <CardHeader
        title="What members can do"
        hint="For every panel at once. SampConnect checks each of these again on its server. Voice and video calls do not exist here."
      />
      <ul className="divide-y divide-border">
        {line(
          'enabled',
          'SampConnect is open',
          'The main switch. Off: no dashboard shows it and nobody can open it. Nothing is deleted.',
        )}
        {line('connectionRequests', 'New connection requests', 'Off: people keep the connections they have.')}
        {line(
          'messaging',
          'Messages',
          'Text only, and only between two people who accepted a connection. Files go to the Support Team alone.',
        )}
      </ul>
      <div className="grid gap-4 border-t border-border px-5 py-4 md:grid-cols-2">
        <label className="block text-[13px] font-medium">
          Largest file (KB)
          <input
            type="number"
            min={10}
            max={1024}
            className={`${input} num mt-1 max-w-40`}
            disabled={ro}
            value={kb || ''}
            onChange={(e) => set({ maxFileBytes: Math.round(Number(e.target.value) * 1024) })}
          />
          <span className="mt-1 block text-xs font-normal text-fg-3">
            Profile photos, the calendar and files to the Support Team. 1024 KB (1 MB) at most. A status photo
            or video has its own limit: 10 MB, video 30 seconds.
          </span>
        </label>
        <label className="block text-[13px] font-medium">
          Days between the notice and being listed
          <input
            type="number"
            min={1}
            max={90}
            className={`${input} num mt-1 max-w-40`}
            disabled={ro}
            value={d.noticeDays || ''}
            onChange={(e) => set({ noticeDays: Number(e.target.value) })}
          />
          <span className="mt-1 block text-xs font-normal text-fg-3">
            So people can say no before anyone sees them.
          </span>
        </label>
        <fieldset className="md:col-span-2" disabled={ro}>
          <legend className="mb-2 text-[13px] font-medium">Sections (the lit ones are on)</legend>
          <div className="flex flex-wrap gap-2">
            {OTHER_SECTIONS.map(([k, name]) => (
              <Chip
                key={k}
                on={!d.sectionsOff.includes(k)}
                disabled={ro}
                onClick={() => set({ sectionsOff: flip(d.sectionsOff, k) })}
              >
                {name}
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-xs text-fg-3">
            Games, Brain Arena, Streaks & Rewards and Rankings have their own screen:{' '}
            <Link className="font-medium text-accent hover:underline" href="/connect/games">
              Rankings & games
            </Link>
            . So has{' '}
            <Link className="font-medium text-accent hover:underline" href="/connect/live-now">
              LIVE NOW
            </Link>
            .
          </p>
        </fieldset>
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={!same(d, view)}
          problem={problem}
          onSave={(reason, clear) => {
            const patch = Object.fromEntries(
              (Object.keys(d) as (keyof ConnectRules)[])
                .filter((k) => !same(d[k], view[k]))
                .map((k) => [k, d[k]]),
            );
            run(() => saveRulesAction({ ...patch, reason }), 'Saved for every panel', clear);
          }}
        />
      )}
    </Card>
  );
}

/** The sections people play and compete in, and the boards. Saved apart from the other rules. */
export function GamesForm({ view, ro }: { view: ConnectRules; ro: boolean }) {
  const { pending, run } = useChange();
  const start = {
    sectionsOff: CONNECT_GAME_SECTIONS.filter((k) => view.sectionsOff.includes(k)),
    rankingsOff: view.rankingsOff,
  };
  const [d, setD] = useState(start);
  const none = d.sectionsOff.includes('rankings');
  return (
    <Card>
      <CardHeader
        title="What members can play"
        hint="For every panel at once. Off: nobody sees it. Scores, streaks and SampCoins are kept."
      />
      <ul className="divide-y divide-border">
        {CONNECT_GAME_SECTIONS.map((k) => (
          <li key={k} className="flex items-center justify-between gap-4 px-5 py-3">
            <div>
              <p className="text-[13.5px] font-medium">{CONNECT_SECTIONS[k]}</p>
              <p className="text-xs text-fg-3">{GAME_HINT[k]}</p>
            </div>
            <Toggle
              on={!d.sectionsOff.includes(k)}
              readOnly={ro}
              pending={d.sectionsOff.includes(k) !== start.sectionsOff.includes(k)}
              label={CONNECT_SECTIONS[k]}
              onClick={() => setD((x) => ({ ...x, sectionsOff: flip(x.sectionsOff, k) }))}
            />
          </li>
        ))}
      </ul>
      <fieldset
        className="border-t border-border px-5 py-4"
        disabled={ro || none}
        data-testid="connect-rankings"
      >
        <legend className="sr-only">Ranking boards</legend>
        <p className="mb-2 text-[13px] font-medium">Ranking boards (the lit ones are on)</p>
        <div className="flex flex-wrap gap-2">
          {RANKINGS.map(([k, name]) => (
            <Chip
              key={k}
              on={!d.rankingsOff.includes(k)}
              disabled={ro || none}
              onClick={() => setD((x) => ({ ...x, rankingsOff: flip(x.rankingsOff, k) }))}
            >
              {name}
            </Chip>
          ))}
        </div>
        <p className="mt-2 text-xs text-fg-3">
          {none
            ? 'The section Rankings is off, so no board shows.'
            : 'People show by their game name, and each can leave the boards. Teens are never on them. Scores are kept while a board is off.'}
        </p>
      </fieldset>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={!same(d, start)}
          problem={null}
          onSave={(reason, clear) =>
            run(
              () =>
                saveGamesAction({
                  sectionsOff: d.sectionsOff,
                  ...(same(d.rankingsOff, start.rankingsOff) ? {} : { rankingsOff: d.rankingsOff }),
                  reason,
                }),
              'Saved for every panel',
              clear,
            )
          }
        />
      )}
    </Card>
  );
}

const LIVE_TO = [
  ['everyone', 'Every adult member', 'Connected or not. Strangers can only send a connection request.'],
  ['connections', 'Only their connections', 'Strangers see a member only if the member chose “Everyone”.'],
] as const;

/** LIVE NOW: the switch, and what holds for members who chose nothing themselves. */
export function LiveForm({ view, on, ro }: { view: ConnectLive; on: boolean; ro: boolean }) {
  const { pending, run } = useChange();
  const start = { on, ...view };
  const [d, setD] = useState(start);
  const set = (v: Partial<typeof start>) => setD((x) => ({ ...x, ...v }));
  const whole = (n: number, from: number, to: number) => Number.isInteger(n) && n >= from && n <= to;
  const problem = !whole(d.awayMinutes, 5, 240)
    ? 'A member leaves the list after 5 to 240 minutes.'
    : !whole(d.requestsPerHour, 1, 40)
      ? 'Between 1 and 40 requests an hour.'
      : null;
  const number = (key: 'awayMinutes' | 'requestsPerHour', title: string, hint: string, max: number) => (
    <label className="block text-[13px] font-medium">
      {title}
      <input
        type="number"
        min={key === 'awayMinutes' ? 5 : 1}
        max={max}
        className={`${input} num mt-1.5 block max-w-40`}
        disabled={ro}
        value={d[key] || ''}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
      />
      <span className="mt-1 block text-xs font-normal text-fg-3">{hint}</span>
    </label>
  );
  return (
    <Card>
      <CardHeader
        title="Who is online"
        hint="For every panel at once. Nobody gets a notification because somebody came online, and teens are never in the list."
      />
      <div className="flex items-center justify-between gap-4 px-5 py-3">
        <div>
          <p className="text-[13.5px] font-medium">LIVE NOW is on</p>
          <p className="text-xs text-fg-3">
            Off: the section is gone for everybody and nobody is listed. Members keep their own choices.
          </p>
        </div>
        <Toggle
          on={d.on}
          readOnly={ro}
          pending={d.on !== on}
          label="LIVE NOW is on"
          onClick={() => set({ on: !d.on })}
        />
      </div>
      <fieldset className="border-t border-border px-5 py-4" disabled={ro}>
        <legend className="sr-only">Who finds a member there</legend>
        <p className="mb-2 text-[13px] font-medium">Who finds a member who chose nothing</p>
        <div className="grid gap-2 md:grid-cols-2">
          {LIVE_TO.map(([id, title, hint]) => (
            <label key={id} className="flex cursor-pointer gap-3 rounded-xl border border-border p-3">
              <input
                type="radio"
                name="live-visibility"
                className="mt-1"
                checked={d.visibility === id}
                onChange={() => set({ visibility: id })}
              />
              <span>
                <span className="block text-[13px] font-medium">{title}</span>
                <span className="block text-xs text-fg-3">{hint}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-fg-3">
          Each member can hide, choose their connections only, or appear offline. That always wins.
        </p>
      </fieldset>
      <div className="grid gap-4 border-t border-border px-5 py-4 md:grid-cols-2">
        {number(
          'awayMinutes',
          'Leaves the list after so many minutes without use',
          'SampConnect is still open but nobody touches it. Whoever closes it leaves within a minute or two.',
          240,
        )}
        {number(
          'requestsPerHour',
          'Connection requests one member can send in an hour',
          'Against spam, on every screen of SampConnect. The weekly limit of SampConnect holds as well.',
          40,
        )}
      </div>
      <p className="border-t border-border px-5 py-3 text-xs text-fg-3">
        New requests can be stopped altogether in{' '}
        <Link className="font-medium text-accent hover:underline" href="/connect/settings">
          Settings
        </Link>
        . What members report is in{' '}
        <Link className="font-medium text-accent hover:underline" href="/connect/reports">
          Reports
        </Link>
        ; people who blocked each other never see each other here.
      </p>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={!same(d, start)}
          problem={problem}
          onSave={(reason, clear) =>
            run(() => saveLiveAction({ ...d, reason }), 'Saved for every panel', clear)
          }
        />
      )}
    </Card>
  );
}

export function SegmentCard({ s, ro }: { s: ConnectOverview['segments'][number]; ro: boolean }) {
  const { pending, run } = useChange();
  const [off, setOff] = useState<ConnectSection[]>(s.sectionsOff);
  const [open, setOpen] = useState(false);
  const changed = !same([...off].sort(), [...s.sectionsOff].sort());
  return (
    <li>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <p className="min-w-40 flex-1 text-[13.5px] font-medium">
          {s.label}
          <span className="ml-2 text-xs font-normal text-fg-3">
            {fmt(s.people)} people{s.enabled ? '' : ' · SampConnect is off for them'}
            {s.sectionsOff.length ? ` · ${s.sectionsOff.length} sections hidden` : ''}
          </span>
        </p>
        <button type="button" className={btn.ghost} aria-expanded={open} onClick={() => setOpen(!open)}>
          Sections
        </button>
      </div>
      {open ? (
        <div className="flex flex-wrap gap-2 px-5 pb-4">
          {SECTIONS.map(([k, name]) => (
            <Chip key={k} on={!off.includes(k)} disabled={ro} onClick={() => setOff(flip(off, k))}>
              {name}
            </Chip>
          ))}
        </div>
      ) : null}
      {changed && !ro ? (
        <SaveBar
          pending={pending}
          onSave={(reason, clear) =>
            run(() => saveSegmentAction(s.key, { sectionsOff: off, reason }), `Saved for ${s.label}`, clear)
          }
        />
      ) : null}
    </li>
  );
}

export function PanelForm({ p, ro }: { p: ConnectPanelView; ro: boolean }) {
  const { pending, run } = useChange();
  const first = {
    enabled: p.enabled,
    listing: p.listing,
    origins: p.origins.join('\n'),
    notice: p.notice,
    privacyPageUpdated: p.privacyPageUpdated,
    news: p.news,
  };
  const [d, setD] = useState(first);
  const set = (v: Partial<typeof d>) => setD((x) => ({ ...x, ...v }));
  const problem = d.enabled && !d.privacyPageUpdated ? 'Confirm the privacy page first.' : null;
  const tick = (key: 'privacyPageUpdated', text: string) => (
    <label className="inline-flex items-start gap-2 text-[13px]">
      <input
        type="checkbox"
        className="mt-0.5 accent-accent"
        checked={d[key]}
        disabled={ro}
        onChange={() => set({ [key]: !d[key] })}
      />
      {text}
    </label>
  );
  return (
    <Card>
      <CardHeader
        title={p.name}
        hint={
          p.supported
            ? `${fmt(p.people)} accounts · ${fmt(p.noticed)} saw the notice · ${fmt(p.optedOut)} said no · read ${fmtDate(p.readAt)}`
            : 'This panel’s build does not know SampConnect yet. Update it, then press Check contract on Panel connections.'
        }
        action={
          <span className="inline-flex items-center gap-2">
            <Toggle
              on={d.enabled}
              readOnly={ro}
              pending={d.enabled !== p.enabled}
              label={`SampConnect on ${p.name}`}
              onClick={() => set({ enabled: !d.enabled })}
            />
            <ToggleLabel on={d.enabled} />
          </span>
        }
      />
      {p.problem ? <p className="px-5 pt-3 text-[12.5px] text-danger">{p.problem}</p> : null}
      <div className="grid gap-4 px-5 py-4 md:grid-cols-2">
        <label className="block text-[13px] font-medium">
          Who is listed in the Network
          <select
            className={`${input} mt-1`}
            disabled={ro || p.sensitive}
            value={d.listing}
            onChange={(e) => set({ listing: e.target.value === 'join' ? 'join' : 'notice' })}
          >
            <option value="notice">Adults, after a notice they can say no to</option>
            <option value="join">Only who presses Join</option>
          </select>
          <span className="mt-1 block text-xs font-normal text-fg-3">
            {p.sensitive
              ? 'A health panel is always Join only, and nobody in SampConnect can see that someone comes from it.'
              : 'Nobody in SampConnect sees which panel someone comes from.'}
          </span>
        </label>
        <label className="block text-[13px] font-medium">
          Addresses of the site (one per line)
          <textarea
            rows={3}
            className={`${input} mt-1`}
            disabled={ro}
            value={d.origins}
            onChange={(e) => set({ origins: e.target.value })}
          />
        </label>
        <label className="block text-[13px] font-medium">
          {d.listing === 'join' ? 'Invitation title' : 'Notice title'}
          <input
            className={`${input} mt-1`}
            disabled={ro}
            maxLength={80}
            value={d.notice.title}
            onChange={(e) => set({ notice: { ...d.notice, title: e.target.value } })}
          />
        </label>
        <label className="block text-[13px] font-medium">
          Text
          <textarea
            rows={4}
            className={`${input} mt-1`}
            disabled={ro}
            maxLength={600}
            value={d.notice.message}
            onChange={(e) => set({ notice: { ...d.notice, message: e.target.value } })}
          />
        </label>
        <div className="grid gap-2 md:col-span-2">
          {tick('privacyPageUpdated', 'The panel’s published privacy page describes SampConnect')}
        </div>
        <fieldset className="rounded-xl border border-border p-4 md:col-span-2">
          <legend className="px-1 text-[13px] font-medium">New surveys and profiles</legend>
          <p className="text-xs text-fg-3">
            When a new survey or profile comes for a member, the panel’s bell and SampConnect inside the
            dashboard say so, also while they play. It says only that something new came, never which one.
            {p.newsSupported
              ? ''
              : ' This panel’s build can’t do it yet: update it, then press Check contract on Panel connections.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
            {(
              [
                ['adults', 'Adults'],
                ['teens', 'Teens, after their parent’s yes'],
              ] as const
            ).map(([k, label]) => (
              <span key={k} className="inline-flex items-center gap-2 text-[13px]">
                <Toggle
                  on={d.news[k]}
                  readOnly={ro}
                  pending={d.news[k] !== p.news[k]}
                  label={`New surveys and profiles on ${p.name}: ${label}`}
                  onClick={() => set({ news: { ...d.news, [k]: !d.news[k] } })}
                />
                {label}
                <ToggleLabel on={d.news[k]} />
              </span>
            ))}
          </div>
        </fieldset>
      </div>
      {ro ? null : (
        <SaveBar
          pending={pending}
          changed={!same(d, first)}
          problem={problem}
          onSave={(reason, clear) =>
            run(
              () =>
                savePanelAction(p.panel, {
                  ...d,
                  origins: d.origins.split(/\s+/).filter(Boolean),
                  reason,
                }),
              `Saved for ${p.name}`,
              clear,
            )
          }
        />
      )}
      {!ro && p.keySet ? (
        <div className="border-t border-border px-5 py-3">
          <AskReason
            label="New launch key"
            done="The panel has its new key; the old one stopped."
            work={(reason) => panelKeyAction(p.panel, reason)}
          />
        </div>
      ) : null}
    </Card>
  );
}

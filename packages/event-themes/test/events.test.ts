import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  DEFAULT_PREFS,
  addDays,
  datesIn,
  designTheme,
  occurrencesOf,
  pick,
  type Audience,
  type EventDef,
  type Occurrence,
  type Theme,
} from '../src/index.js';
import { FLAG_CODES } from '../src/runtime/flags.js';
import { LANDMARKS, LANDS } from '../src/runtime/land.js';
import { LAYERS } from '../src/runtime/layers.js';
import { MOTIFS, parseArt } from '../src/runtime/motifs.js';
import { MOVES } from '../src/runtime/moves.js';
import { OPENERS } from '../src/runtime/openers.js';
import { TRIMS } from '../src/runtime/trims.js';
import { tileSvg, TILES } from '../src/runtime/tiles.js';
import { contrast, eventTokens, skyOf } from '../src/runtime/tokens.js';
import { WALLS } from '../src/runtime/walls.js';
import { WORLD_IDS, worldOf } from '../src/worlds.js';
import { ALL_LAYERS, motifsOf } from '../src/runtime/scene.js';

const by = (id: string): EventDef => {
  const e = CATALOG.find((x) => x.id === id);
  if (!e) throw new Error(id);
  return e;
};
const FIREWORKS = ['sphere', 'ring', 'willow', 'chakri', 'rocket'];
/** Every name in a theme that the engine does not know. */
const unknown = (t: Theme): string[] => {
  const bad: string[] = [];
  const motif = (n: string) =>
    MOTIFS.get(n) || (n.startsWith('flag/') && FLAG_CODES.includes(n.slice(5))) || bad.push(`motif ${n}`);
  const [hero, move] = t.hero.split(':') as [string, string];
  if (hero === 'flag') FLAG_CODES.includes(move) || bad.push(`flag ${move}`);
  else {
    motif(hero);
    MOVES[move] || bad.push(`move ${move}`);
  }
  [...t.with, ...t.tap].forEach(motif);
  LANDS[t.land] || bad.push(`land ${t.land}`);
  OPENERS[t.open] || bad.push(`open ${t.open}`);
  if (t.trim.startsWith('hang:')) motif(t.trim.slice(5));
  else TRIMS[t.trim] || bad.push(`trim ${t.trim}`);
  for (const l of t.layers) {
    const [kind, names] = l.split(':') as [string, string?];
    LAYERS[kind] || bad.push(`layer ${kind}`);
    if (names)
      for (const n of names.split('+'))
        kind === 'fireworks' ? FIREWORKS.includes(n) || bad.push(`firework ${n}`) : motif(n);
  }
  return bad;
};

describe('the drawings', () => {
  it('can all be read', () => {
    for (const n of MOTIFS.names) expect(MOTIFS.get(n)!.length, n).toBeGreaterThan(0);
    for (const n of LANDMARKS.names) expect(LANDMARKS.get(n)!.length, n).toBeGreaterThan(0);
    for (const [name, land] of Object.entries(LANDS)) {
      for (const [mark] of land.places) expect(LANDMARKS.names, `${name}: ${mark}`).toContain(mark);
      if (land.extra) expect(MOTIFS.names).toContain(land.extra);
    }
  });
  it('refuses a paint or shape it does not know', () => {
    expect(() => parseArt('?? O(1,1,1)')).toThrow();
    expect(() => parseArt('a M1 1z')).toThrow();
  });
});

describe('the catalogue', () => {
  it('has no repeated id and only names the engine can draw', () => {
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
    for (const e of CATALOG) expect(unknown(e.theme), e.id).toEqual([]);
  });
  it('gives every event its own look', () => {
    const heroes = CATALOG.map((e) => e.theme.hero.replace(/:(?!..$).*/, ''));
    expect(heroes.filter((h, i) => heroes.indexOf(h) !== i)).toEqual([]);
    expect(new Set(CATALOG.map((e) => e.theme.pal.join())).size).toBe(CATALOG.length);
    expect(new Set(CATALOG.map((e) => [e.theme.land, ...e.theme.layers].join())).size).toBe(CATALOG.length);
  });
  it('starts major events 7 days early and all others on the day', () => {
    for (const e of CATALOG) {
      if (e.level === 1) expect(e.lead, e.id).toBe(7);
      if (e.level >= 3) expect(e.lead, e.id).toBe(0);
    }
    for (const id of [
      'christmas',
      'diwali',
      'india-independence-day',
      'us-independence-day',
      'new-years-eve',
      'new-years-day',
      'eid-al-fitr',
      'holi',
      'easter',
      'lunar-new-year',
    ])
      expect(by(id).level, id).toBe(1);
  });
  it('keeps days of mourning quiet', () => {
    for (const e of CATALOG.filter((x) => x.tone === 'solemn')) {
      expect(e.greeting, e.id).not.toMatch(/happy|merry|celebrat/i);
      expect(e.theme.layers.join(), e.id).not.toMatch(/fireworks|confetti/);
    }
  });
  it('never speaks to a member about their own health', () => {
    for (const e of CATALOG.filter((x) => x.category === 'health'))
      expect(`${e.greeting} ${e.message}`, e.id).not.toMatch(
        /your (condition|illness|disease|diagnosis|treatment|symptom)/i,
      );
  });
  it('finds a date for every event in every year, without a year in any rule', () => {
    for (const e of CATALOG)
      for (let y = 2026; y <= 2040; y++) expect(datesIn(e.rule, y).length, `${e.id} ${y}`).toBeGreaterThan(0);
  });
});

describe('dates', () => {
  const first = (id: string, y: number) => datesIn(by(id).rule, y)[0];
  it.each([
    ['diwali', 2024, '2024-10-31'],
    ['diwali', 2025, '2025-10-20'],
    ['diwali', 2026, '2026-11-08'],
    ['diwali', 2027, '2027-10-29'],
    ['holi', 2025, '2025-03-14'],
    ['holi', 2026, '2026-03-04'],
    ['holi', 2027, '2027-03-23'],
    ['dussehra', 2026, '2026-10-20'],
    ['dussehra', 2027, '2027-10-09'],
    ['navratri', 2027, '2027-09-30'],
    ['raksha-bandhan', 2026, '2026-08-28'],
    ['onam', 2027, '2027-09-12'],
    ['gurpurab', 2027, '2027-11-14'],
    ['easter', 2027, '2027-03-28'],
    ['easter', 2028, '2028-04-16'],
    ['good-friday', 2027, '2027-03-26'],
    ['lunar-new-year', 2027, '2027-02-06'],
    ['lunar-new-year', 2026, '2026-02-17'],
    ['seollal', 2027, '2027-02-07'],
    ['mid-autumn', 2027, '2027-09-15'],
    ['rosh-hashanah', 2027, '2027-10-02'],
    ['thanksgiving-us', 2027, '2027-11-25'],
    ['thanksgiving-ca', 2027, '2027-10-11'],
    ['mothers-day', 2027, '2027-05-09'],
  ])('%s %i is %s', (id, y, day) => expect(first(id, y)).toBe(day));
});

const all = (from: string, to: string, defs = CATALOG) => defs.flatMap((e) => occurrencesOf(e, from, to));
const shown = (
  day: string,
  country: string | undefined,
  audience: Audience = 'consumer',
  prefs = DEFAULT_PREFS,
) => pick(all(addDays(day, -40), addDays(day, 40)), day, { audience, country, prefs });

describe('what a dashboard shows', () => {
  it('turns Christmas on 7 days before, and off after the day', () => {
    expect(shown('2026-12-17', 'US')?.main.id).not.toBe('christmas');
    const start = shown('2026-12-18', 'US')!;
    expect([start.main.id, start.phase, start.daysLeft]).toEqual(['christmas', 'lead', 7]);
    expect(shown('2026-12-24', 'US')).toMatchObject({ main: { id: 'christmas' }, daysLeft: 1 });
    expect(shown('2026-12-25', 'US')).toMatchObject({ main: { id: 'christmas' }, phase: 'on', dayOf: 1 });
    expect(shown('2026-12-26', 'US')?.main.id).toBe('new-years-eve');
    expect(shown('2026-12-26', 'GB')?.main.id).toBe('boxing-day');
  });
  it('passes from New Year’s Eve to New Year’s Day at midnight', () => {
    expect(shown('2026-12-31', 'IN')?.main.id).toBe('new-years-eve');
    expect(shown('2027-01-01', 'IN')?.main.id).toBe('new-years-day');
    expect(shown('2027-01-02', 'IN')?.main.id).not.toBe('new-years-day');
  });
  it('goes back to the normal look when nothing is on', () => {
    const quiet = Array.from({ length: 365 }, (_, i) => addDays('2027-01-01', i)).filter(
      (d) => !shown(d, 'IN'),
    );
    expect(quiet.length).toBeGreaterThan(20);
  });
  it('keeps national days in their own country', () => {
    expect(shown('2027-08-15', 'IN')?.main.id).toBe('india-independence-day');
    expect(shown('2027-08-08', 'IN')).toMatchObject({ main: { id: 'india-independence-day' }, daysLeft: 7 });
    expect(shown('2027-08-15', 'US')?.main.id).not.toBe('india-independence-day');
    expect(shown('2027-07-04', 'US')?.main.id).toBe('us-independence-day');
    expect(shown('2027-07-04', undefined)?.main.id).not.toBe('us-independence-day');
  });
  it('dates Eid by country', () => {
    expect(shown('2027-03-09', 'AE')).toMatchObject({ main: { id: 'eid-al-fitr' }, phase: 'on' });
    expect(shown('2027-03-09', 'IN')).toMatchObject({
      main: { id: 'eid-al-fitr' },
      phase: 'lead',
      daysLeft: 1,
    });
    expect(shown('2027-03-10', 'IN')).toMatchObject({ main: { id: 'eid-al-fitr' }, phase: 'on' });
  });
  it('lets a one-day event through a month-long one, and names the other', () => {
    expect(shown('2027-10-10', 'US', 'consumer')?.main.level).toBeLessThan(4);
    const c = shown('2027-10-10', 'US', 'consumer')!;
    expect(c.also.length).toBeLessThanOrEqual(2);
    expect(c.also.map((a) => a.id)).not.toContain(c.main.id);
  });
  it('respects the person: no cultural days, one hidden, or none at all', () => {
    expect(shown('2026-12-25', 'US', 'consumer', { mode: 'essential', hidden: [] })?.main.cultural).not.toBe(
      true,
    );
    expect(shown('2026-12-25', 'US', 'consumer', { mode: 'all', hidden: ['christmas'] })?.main.id).not.toBe(
      'christmas',
    );
    expect(shown('2026-12-25', 'US', 'consumer', { mode: 'off', hidden: [] })).toBeNull();
  });
  it('gives the same answer whatever order the list is in', () => {
    const list = all('2026-12-01', '2027-02-10');
    for (let i = 0; i < 40; i++) {
      const day = addDays('2026-12-10', i);
      expect(pick([...list].reverse(), day, { audience: 'teen', country: 'IN' })?.main.id).toBe(
        pick(list, day, { audience: 'teen', country: 'IN' })?.main.id,
      );
    }
  });
  it('covers every audience on the big days', () => {
    for (const a of [
      'consumer',
      'professional',
      'teen',
      'patient',
      'caregiver',
      'hcp',
      'admin',
    ] as Audience[]) {
      expect(shown('2026-12-25', 'IN', a)?.main.id).toBe('christmas');
      expect(shown('2027-10-29', 'IN', a)?.main.id).toBe('diwali');
    }
  });
  it('uses a corrected date in place of the computed one', () => {
    const [o] = occurrencesOf(by('diwali'), '2027-01-01', '2027-12-31', { 2027: '2027-10-30' });
    expect([o!.from, o!.start]).toEqual(['2027-10-23', '2027-10-30']);
  });
});

describe('colours', () => {
  it('always read: text on the accent, the accent on the card and on its pale fill', () => {
    for (const e of CATALOG)
      for (const dark of [false, true]) {
        const t = eventTokens(e.theme, dark);
        expect(contrast(t.onAccent, t.accent), `${e.id} on accent`).toBeGreaterThanOrEqual(4.5);
        for (const c of [t.accent, t.accent2]) {
          expect(contrast(c, dark ? '#111827' : '#ffffff'), `${e.id} on card`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(c, t.soft), `${e.id} on soft`).toBeGreaterThanOrEqual(4.5);
        }
        for (const c of [t.fill, t.fill2, t.deep])
          expect(contrast('#ffffff', c), `${e.id} white on ${c}`).toBeGreaterThanOrEqual(4.5);
      }
  });
});

describe('the world of an event', () => {
  it('has a background pattern and an icon shape the engine can draw, for every event', () => {
    const bad = CATALOG.flatMap((e) => {
      const w = worldOf(e);
      return [
        WALLS[w.wall] ? '' : `${e.id}: wall ${w.wall}`,
        TILES.has(w.tile) ? '' : `${e.id}: tile ${w.tile}`,
      ];
    }).filter(Boolean);
    expect(bad).toEqual([]);
    expect(WORLD_IDS.filter((id) => !CATALOG.some((e) => e.id === id))).toEqual([]);
  });
  it('is not the same for two events: pattern, icons, landscape, colours and drawings together', () => {
    const seen = new Map<string, string[]>();
    for (const e of CATALOG) {
      const w = worldOf(e);
      const key = [w.wall, w.tile, w.night, e.theme.land, e.theme.pal, motifsOf(e.theme)].join('|');
      seen.set(key, [...(seen.get(key) ?? []), e.id]);
    }
    expect([...seen.values()].filter((ids) => ids.length > 1)).toEqual([]);
  });
  it('uses the evening look only where the day is about the night', () => {
    const night = CATALOG.filter((e) => worldOf(e).night).map((e) => e.id);
    expect(night).toEqual(expect.arrayContaining(['diwali', 'new-years-eve', 'ramadan', 'halloween']));
    expect(night.length).toBeLessThan(CATALOG.length / 8);
    expect(night).not.toContain('world-health-day');
  });
  it('keeps text readable on every background and white readable on every bar and button', () => {
    const bad: string[] = [];
    for (const e of CATALOG)
      for (const dark of [false, true]) {
        const w = worldOf(e);
        const t = eventTokens(e.theme, dark || w.night, w.sky);
        for (const sky of skyOf(e.theme, dark || w.night, w.sky)) {
          if (contrast(t.ink, sky) < 7) bad.push(`${e.id} ink on ${sky} ${contrast(t.ink, sky).toFixed(1)}`);
          if (contrast(t.mute, sky) < 4.5)
            bad.push(`${e.id} mute on ${sky} ${contrast(t.mute, sky).toFixed(1)}`);
        }
        for (const bar of [t.deep, t.deep2, t.fill, t.fill2])
          if (contrast('#ffffff', bar) < 4.5) bad.push(`${e.id} white on ${bar}`);
        for (const c of [t.ink, t.mute]) if (contrast(c, t.card) < 4.5) bad.push(`${e.id} ${c} on card`);
      }
    expect(bad).toEqual([]);
  });
  it('draws icon shapes as clean pictures and has four layers that can be turned off one by one', () => {
    for (const name of TILES.names)
      expect(tileSvg(name, '#123456', '#fedcba')).toMatch(/^<svg [^>]*>.*<\/svg>$/s);
    expect(ALL_LAYERS).toEqual({ base: true, art: true, air: true, accents: true });
  });
});

describe('a new event', () => {
  it('gets a drawable theme of its own from its name', () => {
    const names = [
      'Coffee Week',
      'Founders Day',
      'Zonal Quality Meet',
      'River Festival',
      'Harvest Fair',
      'Panel Birthday',
      'Xyz',
    ];
    const looks = names.map((n) => designTheme(n.toLowerCase().replace(/\W+/g, '-'), n, 'community'));
    looks.forEach((t) => expect(unknown(t)).toEqual([]));
    expect(new Set(looks.map((t) => t.pal.join())).size).toBe(names.length);
    expect(looks[0]!.hero).toBe('coffeecup:steam');
    for (const c of ['national', 'international', 'festival', 'professional', 'health', 'community'] as const)
      for (let i = 0; i < 40; i++)
        expect(unknown(designTheme(`e${i}`, 'Something', c, i % 9 ? 'celebration' : 'solemn'))).toEqual([]);
  });
});
export type { Occurrence };

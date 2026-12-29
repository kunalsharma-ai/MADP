import type { Theme } from '../types.js';
import type { World } from '../worlds.js';
import { blend, liftAll, rgba, spriteCache } from './draw.js';
import { motifSvg } from './motifs.js';
import { motifsOf } from './scene.js';
import { tileSvg } from './tiles.js';
import { eventTokens } from './tokens.js';

/**
 * Where a dashboard keeps its parts, as CSS selectors. The engine writes one style sheet from it, so every site is
 * dressed by the same rules, a new event needs no change in any component, and taking the sheet away brings the
 * dashboard back exactly as it was. Every part may be left out.
 */
export interface Parts {
  /** Page backgrounds that would hide the picture. */
  clear?: string;
  /** The top bar and the side menu: both get the event's deep colour with its pattern. */
  header?: string;
  side?: string;
  /** Logos drawn for a white ground. */
  logos?: string;
  /** Menus and pop-ups inside those bars keep the site's own colours. */
  pops?: string;
  /** Rows of the menu, the row of the open page, and the box an icon sits in. */
  row?: string;
  on?: string;
  tile?: string;
  /** Icon boxes on the pages themselves. */
  icons?: string;
  /** Plain cards; and cards with a picture of their own, which only get the event's edge. */
  cards?: string;
  edges?: string;
  /** The large pictures at the top of a page: dark ones with white text, and light ones with dark text. */
  heroes?: string;
  panels?: string;
  /** The same, for a site whose picture stays light with dark text in its dark look. */
  bright?: string;
  /** Section headings. */
  titles?: string;
  /** Small bullets beside headings; they become the section's drawing. */
  dots?: string;
  primary?: string;
  ghost?: string;
  inputs?: string;
  heads?: string;
  rules?: string;
  tips?: string;
  empty?: string;
  loading?: string;
  bars?: string;
  /** The column of the page: room for the ornaments above and the landscape below. */
  main?: string;
  /** The site's own variables for text, quiet text, surfaces, lines, and coloured text. */
  tokens?: { ink?: string[]; mute?: string[]; face?: string[]; line?: string[]; accent?: string[] };
}

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const faded = (svg: string, a: number) => svg.replace('<svg ', `<svg opacity="${a}" `);

/** Each part of the dashboard as an SVG picture of the event: small drawings, watermarks, icon shapes, a border. */
function pictures(theme: Theme, world: World, dark: boolean) {
  const t = eventTokens(theme, dark, world.sky);
  const pal = liftAll(theme.pal);
  const names = motifsOf(theme);
  const draw = (name: string) => {
    if (!name.startsWith('flag/')) return motifSvg(name, pal, 48);
    const pic = spriteCache(pal, 1)(name, 72);
    return pic
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72" width="48" height="48"><image width="72" height="72" href="${pic.toDataURL()}"/></svg>`
      : '';
  };
  const all = names.map(draw).filter(Boolean);
  const at = (i: number) => all[i % all.length] ?? '';
  const border = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 28" width="240" height="28"><path d="M0 14H98M142 14H240" stroke="${rgba(theme.pal[2], 0.75)}" stroke-width="2"/><circle cx="92" cy="14" r="3.4" fill="${t.accent}"/><circle cx="148" cy="14" r="3.4" fill="${t.accent}"/>${at(
    0,
  )
    .replace('<svg ', '<svg x="106" y="0" ')
    .replace(/width="48" height="48"/, 'width="28" height="28"')}</svg>`;
  return {
    tokens: t,
    small: Array.from({ length: 8 }, (_, i) => uri(at(i))),
    marks: Array.from({ length: 4 }, (_, i) => uri(faded(at(i), dark ? 0.2 : 0.17))),
    tiles: [uri(tileSvg(world.tile, t.fill, theme.pal[2])), uri(tileSvg(world.tile, t.fill2, theme.pal[2]))],
    border: uri(border),
  };
}

let ids = 0;
/** Puts the event's look on a dashboard, or takes it off. */
export function mountSkin(target: HTMLElement, parts: Parts) {
  const id = String(++ids);
  // Stated four times, so it wins from the sites' own mode and palette rules whatever order they load in.
  const S = `[data-evt-skin="${id}"]`.repeat(4);
  const sheet = new CSSStyleSheet();
  let blobs: string[] = [];
  const all = (list: string | undefined, end = '', from = S) =>
    (list ?? '')
      .split(/,(?![^(]*\))/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => `${from} ${x}${end}`)
      .join(',');
  /** A rule, or nothing when the site has no such part. */
  const rule = (list: string | undefined, css: string, end = '') => (list ? `${all(list, end)}{${css}}` : '');
  const { ink = [], mute = [], face = [], line = [], accent = [] } = parts.tokens ?? {};
  const own = [...ink, ...mute, ...face, ...line, ...accent];

  return {
    put(theme: Theme, world: World, dark: boolean, still: boolean) {
      const p = pictures(theme, world, dark);
      const t = p.tokens;
      const deep = t.deep2;
      const c = theme.pal[2];
      const inBar = [
        ...ink.map((v) => `${v}:#fff`),
        ...mute.map((v) => `${v}:rgba(255,255,255,.84)`),
        ...face.map((v) => `${v}:rgba(255,255,255,.13)`),
        ...line.map((v) => `${v}:rgba(255,255,255,.22)`),
        ...accent.map((v) => `${v}:${blend(c, '#ffffff', 0.45)}`),
      ].join(';');
      const bar = `color:#fff;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;${inBar}`;
      const tile = `background:var(--evt-tile,${p.tiles[0]}) center/100% 100% no-repeat!important;color:#fff!important;border:0!important;border-radius:0!important;box-shadow:none!important;overflow:visible!important;position:relative`;
      const badge = `content:"";position:absolute;inset:auto -5px -5px auto;width:46%;height:46%;min-width:13px;min-height:13px;transform:none;opacity:1;border-radius:0;box-shadow:none;animation:none;background:var(--evt-m,${p.small[0]}) center/contain no-repeat;pointer-events:none`;
      const css = [
        `${S}{--evt-pic-side:none;--evt-pic-top:none;--evt-ink:${t.ink};--evt-mute:${t.mute};--evt-a:${t.accent};--evt-glow:${c};--evt-halo:${rgba(t.ground, 0.9)};--evt-s:${p.small[0]};scrollbar-color:${t.accent} transparent}`,
        // Quiet text sits on the picture in places, so it is a little stronger than usual.
        own.length
          ? `${S}{${mute.map((v) => `${v}:${t.mute};`).join('')}${dark ? face.map((v) => `${v}:${t.card};`).join('') : ''}${own.map((v, i) => `--evt0-${i}:var(${v});`).join('')}}`
          : '',
        `${S} ::selection{background:${t.fill};color:#fff}`,
        rule(parts.clear, 'background:transparent!important'),
        rule(
          parts.header,
          `${bar};background:var(--evt-pic-top) center/auto 100% repeat-x,linear-gradient(100deg,${t.deep},${deep} 55%,${t.deep})!important;border-bottom:2px solid;border-image:linear-gradient(90deg,${c},${t.fill},${c}) 1`,
        ),
        rule(
          parts.side,
          `${bar};background:linear-gradient(0deg,${rgba(deep, 0.72)} 90px,${rgba(deep, 0)} 260px),var(--evt-pic-side) left bottom/300px auto no-repeat,linear-gradient(180deg,${t.deep},${deep})!important;border-inline-end:1px solid ${rgba(c, 0.45)}!important`,
        ),
        rule(
          parts.logos,
          'background:#fff!important;border-radius:12px;padding:4px 9px;box-sizing:border-box',
        ),
        parts.pops && own.length
          ? `${all(parts.pops)}{${own.map((v, i) => `${v}:var(--evt0-${i});`).join('')}${ink[0] ? `color:var(${ink[0]})` : ''}}`
          : '',
        rule(
          parts.on,
          `background:linear-gradient(90deg,${rgba(c, 0.34)},rgba(255,255,255,.1))!important;color:#fff!important;box-shadow:inset 3px 0 0 ${c}!important`,
        ),
        rule(parts.tile, tile),
        rule(parts.tile, badge, '::after'),
        ...(parts.row && parts.tile
          ? Array.from(
              { length: 8 },
              (_, i) =>
                `${all(parts.row, `:nth-child(8n+${i + 1})`)}{--evt-m:${p.small[i]};--evt-tile:${p.tiles[i % 2]}}`,
            )
          : []),
        rule(parts.icons, tile),
        rule(parts.icons, badge.replace('--evt-m,', '--evt-s,'), '::after'),
        rule(
          parts.cards,
          `background-color:${t.card}!important;background-image:var(--evt-w,${p.marks[0]})!important;background-repeat:no-repeat!important;background-size:104px!important;background-position:right -18px bottom -18px!important`,
        ),
        ...(parts.cards
          ? [1, 2, 3].map((i) => `${all(parts.cards, `:nth-child(4n+${i + 1})`)}{--evt-w:${p.marks[i]}}`)
          : []),
        rule(
          [parts.cards, parts.edges].filter(Boolean).join(','),
          `border-color:${rgba(t.accent, 0.3)}!important;box-shadow:0 0 0 1px ${rgba(c, dark ? 0.24 : 0.36)},0 14px 34px -18px ${rgba(t.deep, dark ? 0.9 : 0.5)}!important`,
        ),
        rule(
          parts.titles,
          `content:"";display:inline-block;flex:none;width:1.2em;height:1.2em;margin-inline-end:.42em;vertical-align:-.24em;background:var(--evt-s) center/contain no-repeat`,
          '::before',
        ),
        rule(
          parts.heroes,
          `background:linear-gradient(100deg,${t.deep} 20%,${rgba(t.deep, 0)}),var(--evt-pic-top) center/auto 84px,linear-gradient(115deg,${t.deep},${deep})!important;color:#fff;${inBar}`,
        ),
        rule(parts.heroes, 'color:#fff', ' h1'),
        rule(
          parts.bright,
          `background:linear-gradient(100deg,#fff 25%,#fff0),var(--evt-pic-top) center/auto 84px,radial-gradient(80% 130% at 88% 20%,${rgba(c, 0.55)},transparent 70%),linear-gradient(115deg,#fff,${blend('#ffffff', t.fill, 0.2)})!important`,
        ),
        rule(
          parts.panels,
          `background:linear-gradient(100deg,${t.card} 25%,${rgba(t.card, 0)}),var(--evt-pic-top) center/auto 84px,radial-gradient(80% 130% at 88% 20%,${rgba(c, dark ? 0.32 : 0.5)},transparent 70%),linear-gradient(115deg,${t.card},${blend(t.card, t.fill, dark ? 0.3 : 0.16)})!important`,
        ),
        rule(
          parts.dots,
          `background:var(--evt-s) center/contain no-repeat!important;width:18px;height:18px;border-radius:0;box-shadow:none;animation:none`,
        ),
        rule(parts.titles, `text-shadow:0 0 10px var(--evt-halo),0 0 3px var(--evt-halo)`),
        rule(
          parts.primary,
          `background:linear-gradient(100deg,${t.fill},${t.fill2})!important;color:#fff!important;border-color:transparent!important`,
        ),
        rule(
          parts.primary,
          `box-shadow:0 0 0 3px ${rgba(c, 0.5)},0 12px 24px -12px ${t.deep}!important`,
          ':hover',
        ),
        rule(parts.ghost, `border-color:${rgba(t.accent, 0.42)}!important`),
        rule(
          parts.ghost,
          `border-color:${t.accent}!important;box-shadow:0 0 0 3px ${rgba(c, 0.32)}!important`,
          ':hover',
        ),
        rule(parts.inputs, `border-color:${rgba(t.accent, 0.42)}!important;caret-color:${t.accent}`),
        rule(
          parts.inputs,
          `border-color:${t.accent}!important;outline:0;box-shadow:0 0 0 3px ${rgba(c, 0.42)}!important`,
          ':focus',
        ),
        rule(parts.heads, `background:${t.soft}!important;box-shadow:inset 0 -2px 0 ${rgba(c, 0.8)}`),
        rule(
          parts.rules,
          `border:0!important;height:28px!important;background:${p.border} center/240px 28px no-repeat!important;opacity:1`,
        ),
        rule(
          parts.tips,
          `background:${t.deep}!important;color:#fff!important;box-shadow:0 0 0 1px ${rgba(c, 0.7)},0 10px 24px -10px #000!important`,
        ),
        rule(
          parts.empty,
          `background-image:var(--evt-s)!important;background-repeat:no-repeat!important;background-position:center 14px!important;background-size:52px!important;padding-top:78px!important`,
        ),
        rule(
          parts.loading,
          `background-image:linear-gradient(90deg,${t.soft},${rgba(c, 0.38)},${t.soft})!important`,
        ),
        rule(parts.bars, `background:linear-gradient(90deg,${t.fill},${c})!important`),
        rule(parts.main, `padding-bottom:max(200px,26vh)!important`),
      ];
      sheet.replaceSync(css.filter(Boolean).join('\n'));
      target.dataset.evtSkin = id;
      target.toggleAttribute('data-evt-still', still);
      if (!document.adoptedStyleSheets.includes(sheet))
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      this.section(0, theme);
    },
    /** Every section of the dashboard has a drawing of its own beside its headings. */
    section(n: number, theme: Theme) {
      const names = motifsOf(theme).filter((m) => !m.startsWith('flag/'));
      if (names.length)
        target.style.setProperty('--evt-s', uri(motifSvg(names[n % names.length]!, liftAll(theme.pal), 48)));
    },
    pictures(p: { side: string; top: string } | null) {
      if (!p) return;
      blobs = [p.side, p.top];
      if (p.side) target.style.setProperty('--evt-pic-side', `url("${p.side}")`);
      if (p.top) target.style.setProperty('--evt-pic-top', `url("${p.top}")`);
    },
    off() {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet);
      delete target.dataset.evtSkin;
      target.removeAttribute('data-evt-still');
      for (const v of ['--evt-s', '--evt-pic-side', '--evt-pic-top']) target.style.removeProperty(v);
      blobs.forEach((b) => b && URL.revokeObjectURL(b));
      blobs = [];
    },
  };
}
export type Skin = ReturnType<typeof mountSkin>;

import type { Parts } from '@madp/event-themes/runtime';

/**
 * Where the console keeps its parts, for the special-day engine. The engine dresses these for the day and takes
 * everything off again; a new event needs no change here. The `ev-` classes carry no style of their own.
 */
export const PARTS: Parts = {
  clear: '.aurora',
  header: '.ev-top',
  side: '.ev-side',
  pops: '.ev-top [role=dialog], .ev-top [role=menu], .ev-top select, .ev-side .ev-user',
  row: '.ev-side li',
  on: '.ev-side a[aria-current=page]',
  tile: '.ev-side .ev-tile',
  icons: 'main .ev-tile',
  cards: '.card-sheen, .ev-card:not(.card-sheen *)',
  edges: '.tilt',
  panels: '.hero-band',
  dots: '.bead',
  primary: '.btn-shine',
  inputs:
    'main input:not([type=checkbox], [type=radio], [type=range], [type=color]), main select, main textarea',
  heads: '.table-head',
  rules: 'main hr',
  tips: '[role=tooltip]',
  empty: '.ev-empty',
  loading: '.animate-pulse',
  bars: '.ev-bar',
  main: 'main',
  tokens: {
    ink: ['--text', '--text-2'],
    mute: ['--text-3'],
    face: ['--surface', '--surface-2'],
    line: ['--border', '--side-border'],
  },
};

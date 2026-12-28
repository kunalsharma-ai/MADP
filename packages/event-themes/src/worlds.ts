import type { Category, Theme, Tone } from './types.js';

/** What the whole dashboard is wrapped in on a special day, on top of the drawings its theme names. */
export interface World {
  /** The pattern of the background, one of runtime/walls.ts. */
  wall: string;
  /** The shape icons sit in, one of runtime/tiles.ts. */
  tile: string;
  /** The event belongs to the night: the dashboard shows its evening colours, whatever mode it is in. */
  night: boolean;
  /** Its daytime sky, top to bottom, where the theme's own colours would tell the wrong story. */
  sky?: [string, string, string];
}
export interface WorldOf {
  id: string;
  category: Category;
  tone: Tone;
  theme: Theme;
}

/** Drawn by hand for the days people know best: `wall tile`, then `night` for a night or the three colours of its sky. */
const OWN: Record<string, string> = {
  'new-years-eve': 'bursts burst night',
  'new-years-day': 'bursts balloon',
  christmas: 'frost bauble #bcdcf2 #dcedf9 #f4f9fd',
  'boxing-day': 'tartan gift #cfe3e6 #f3e6d2 #f7f4ec',
  'orthodox-christmas': 'frost star8 night',
  epiphany: 'constellation star8 night',
  diwali: 'rangoli diya night',
  dhanteras: 'rangoli coin',
  'bhai-dooj': 'petals lotus',
  chhath: 'rays sun',
  holi: 'powder splat',
  dussehra: 'rays shield',
  navratri: 'weave mirror',
  'durga-puja': 'rangoli lotus',
  'ganesh-chaturthi': 'petals lotus',
  onam: 'rangoli flower #ffe59a #fff3cf #cfe9c2',
  pongal: 'weave sun',
  lohri: 'weave flame night',
  baisakhi: 'argyle sun',
  'raksha-bandhan': 'petals rosette',
  janmashtami: 'staves feather',
  'maha-shivratri': 'contours drop night',
  gurpurab: 'constellation shield',
  'karva-chauth': 'petals sun night',
  'eid-al-fitr': 'jaali star8 night',
  'eid-al-adha': 'jaali arch',
  ramadan: 'jaali lantern night',
  'islamic-new-year': 'jaali star8',
  mawlid: 'jaali arch',
  hanukkah: 'constellation star6 night',
  easter: 'petals egg #d8ecfb #fdf3cd #cdeeb8',
  carnival: 'argyle mask',
  'thanksgiving-us': 'branches leaf',
  'thanksgiving-ca': 'branches leaf',
  'lunar-new-year': 'cloudheads lantern',
  seollal: 'cloudheads pouch',
  'mid-autumn': 'cloudheads coin night',
  chuseok: 'branches coin',
  'dragon-boat': 'scales drop',
  songkran: 'scales drop #a9e2fb #d3f3fb #fdf0c8',
  'loy-krathong': 'scales lotus night',
  nowruz: 'fronds flower',
  'day-of-the-dead': 'papel flower',
  'cinco-de-mayo': 'papel sun',
  tanabata: 'constellation strip night',
  'kodomo-no-hi': 'scales drop',
  'st-patricks-day': 'fronds clover',
  halloween: 'branches pumpkin night',
  'guy-fawkes': 'bursts burst night',
  'st-lucia': 'frost flame night',
  'valentines-day': 'petals heart #ffd0dc #ffe6ea #ffc9d6',
  'india-independence-day': 'silk rosette #ffcfa6 #fffdf8 #b9e2bf',
  'india-republic-day': 'silk wheel #ffd2ad #fdfdfb #bfe3c4',
  'us-independence-day': 'silk shield',
  'earth-day': 'contours globe #b9dff2 #d5f1ea #c9ebc4',
  'earth-hour': 'constellation globe night',
  'environment-day': 'fronds leaf #cdeffa #e2f6d3 #b8e3a6',
  'space-day': 'constellation burst night',
  'world-health-day': 'clinic cross',
  'mental-health-day': 'contours cloud #cfeee9 #e2ecfb #ddd6f7',
  'heart-day': 'clinic heart',
  'blood-donor-day': 'cells drop',
  'womens-day': 'petals flower #e8d5fb #fde6f3 #fff0c4',
  'mothers-day': 'petals heart',
  'fathers-day': 'tartan shield',
  'music-day': 'staves disc',
  'pride-month': 'silk heart',
  'sleep-day': 'contours cloud night',
};

/** From what an event draws to the background it stands in. First match wins; tried on every name in its theme. */
const WALL_RULES: [RegExp, string][] = [
  [/\b(snow|snowflake|peak)\b/, 'frost'],
  [/\b(powder|splat|brush|crayonline)\b/, 'powder'],
  [/\b(papel|sombrero)\b/, 'papel'],
  [/\b(circuit|digits|pixels|datacentre|brackets|satellite|padlock)\b/, 'circuit'],
  [/\b(blueprint|gears|crane2|bridge|hardhat|gantt|ruler)\b/, 'blueprint'],
  [/\b(notes|equalizer|guitar|threads:.*stage|balletshoes|drum)\b/, 'staves'],
  [/\b(script|books|openbook|scroll|quill|ledger|ballotbox|newspaper)\b/, 'pages'],
  [/\b(cells|petri|filter|liver|kidneys|virus|synapse|helix|blooddrop)\b/, 'cells'],
  [/\b(ecg|stethoscope|hospital|pharmacy|heartpulse|tooth|wristband)\b/, 'clinic'],
  [/\b(hexes|honeycomb|flask|atom|scan|lab)\b/, 'honeycomb'],
  [/\b(dunes|kasbah|domes|geotile|zellige)\b/, 'jaali'],
  [/\b(waves|ripples|splash|swim|ocean|seabed|coast|river|bubbles)\b/, 'scales'],
  [/\b(pagoda|hanok|fuji|redlantern)\b/, 'cloudheads'],
  [/\b(kente|adire|maasaibead|batik|llama|basket|wattle)\b/, 'weave'],
  [/\b(stars|shooting|moonland|orbit:planet)\b/, 'constellation'],
  [/\b(sapling|forest|grass|leaf|fern|sprout|palmleaf|vine|butterfly)\b/, 'fronds'],
  [/\b(breath|fog|mountains|snowmountains|calmhead|lake)\b/, 'contours'],
  [/\b(checker|stadium|football|trophy|suitcase|planeicon|stage)\b/, 'argyle'],
  [/\b(petal|bouquet|garden|rose|carnation|heart)\b/, 'petals'],
  [/\b(sunrise|beams|torch|raisedhands)\b/, 'rays'],
  [/\b(hop|smile|balloon|confetti|children|toytrain)\b/, 'dots'],
  [/\b(tie|mug|house|village|storefront|market)\b/, 'tartan'],
];
const LAND_WALL: [RegExp, string][] = [
  [/^(burj|doha|domes|dunesland|kasbah|watertowers)$/, 'jaali'],
  [/^(fuji|hanok|pagoda)$/, 'cloudheads'],
  [/^(savanna|tablemountain|ricefields)$/, 'weave'],
  [/^(fjord|snowmountains|pines)$/, 'contours'],
  [/^(harbour|coast|marina)$/, 'scales'],
];
const WALL_SPARE: Record<Category, string[]> = {
  national: ['silk'],
  international: ['rays', 'contours', 'dots'],
  festival: ['rangoli', 'petals', 'weave'],
  professional: ['blueprint', 'honeycomb', 'argyle'],
  health: ['clinic', 'cells', 'contours'],
  community: ['dots', 'tartan', 'argyle'],
};
const TILE_RULES: [RegExp, string][] = [
  [/ribbon|heart|love|hand|kind|care/, 'heart'],
  [/leaf|sapling|sprout|tree|pine|recycle|bamboo|tea|palm|olive|laurel/, 'leaf'],
  [/drop|whale|umbrella|fish|boat|wave|koi|kidney|inhaler|water|splash/, 'drop'],
  [/gear|hardhat|wrench|crane2|bridge|compass|gantt|setsquare|torch2/, 'gear'],
  [/bee|honey|atom|flask|microscope|prism|gene|dna|molec/, 'hex'],
  [/globe|satellite|suitcase|translate|speech/, 'globe'],
  [/sun|smile|egg|yoga|orange/, 'sun'],
  [/lotus|flower|tulip|poppy|lily|marigold|bouquet|venus|mimosa|rose|hibiscus|orchid/, 'flower'],
  [/tick|shield|padlock|lock|badge|medal|scales|wristband|safety|fire/, 'shield'],
  [/cloud|dove|sleep|calm|goose|bird|lungs|breathe/, 'cloud'],
  [/book|scroll|quill|ledger|ballot|idcard|blackboard|checklist|newspaper/, 'page'],
  [/note|guitar|vinyl|disc|radio|camera|ear|eye/, 'disc'],
  [/star|spark|rocket|torch|trophy|lightbulb/, 'burst'],
  [/coin|cup|bean|cookie|bread|chocolate|pie/, 'coin'],
  [/candle|flame|lamp|fire/, 'flame'],
];
const TILE_SPARE: Record<Category, string[]> = {
  national: ['rosette', 'shield', 'wheel'],
  international: ['globe', 'burst', 'sun'],
  festival: ['lotus', 'star8', 'flower'],
  professional: ['hex', 'gear', 'page'],
  health: ['cross', 'drop', 'heart'],
  community: ['coin', 'cloud', 'flower'],
};

const spread = (id: string, all: string[]) => {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return all[n % all.length]!;
};

/** The world of any event, also of one that was added in the console a minute ago. */
export function worldOf(e: WorldOf): World {
  const own = OWN[e.id]?.split(' ');
  if (own)
    return {
      wall: own[0]!,
      tile: own[1]!,
      night: own[2] === 'night',
      ...(own.length === 5 ? { sky: own.slice(2) as World['sky'] } : {}),
    };
  const { theme } = e;
  const words = [theme.hero, ...theme.with, theme.land, ...theme.layers].join(' ');
  if (e.tone === 'solemn') return { wall: 'hush', tile: 'cloud', night: false };
  const national = e.category === 'national';
  // A country's own craft before the plain silk of a flag.
  const craft = national ? LAND_WALL.find(([re]) => re.test(theme.land))?.[1] : undefined;
  return {
    wall:
      craft ??
      (national && theme.hero.startsWith('flag') ? 'silk' : WALL_RULES.find(([re]) => re.test(words))?.[1]) ??
      spread(e.id, WALL_SPARE[e.category]),
    tile:
      (national
        ? undefined
        : TILE_RULES.find(([re]) => re.test([theme.hero.split(':')[0], ...theme.with].join(' ')))?.[1]) ??
      spread(e.id, TILE_SPARE[e.category]),
    night: false,
  };
}
export const WORLD_IDS = Object.keys(OWN);

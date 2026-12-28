import type { Category, Theme, Tone } from './types.js';

/**
 * A theme for an event nobody drew: the console's "Add an event" uses it, so a new day has its own look on every
 * dashboard at once. Words in the name choose the centrepiece; the id chooses the rest, so two events never share a look
 * by accident and the same event always gets the same one.
 */
const WORDS: [RegExp, hero: string, mates: string, land: string, layers: string[]][] = [
  [/coffee|cafe/, 'coffeecup:steam', 'coffeebean+mug', 'market', ['fall:coffeebean:10', 'smoke::3']],
  [/tea\b|chai/, 'teacup:steam', 'tealeaf+teapot', 'teagarden', ['swirl:tealeaf:10', 'smoke::3']],
  [
    /book|read|librar|liter/,
    'bookstack:stack',
    'openbook+bookmark',
    'books',
    ['birds:flyingbook:5', 'fall:bookmark:6'],
  ],
  [/music|song|concert/, 'guitar:strum', 'note+vinyl', 'stage', ['notes::2', 'equalizer']],
  [/danc/, 'balletshoes:twirl', 'ribbonbow+note', 'stage', ['ribbons::3', 'beams::4']],
  [/art|craft|paint|design/, 'palette:paint', 'brush+paintblob', 'gallery', ['splat::5', 'brush::3']],
  [/photo|film|cinema|movie/, 'camera:flash', 'polaroid', 'gallery', ['flash::3', 'bokeh::9']],
  [
    /sport|game|match|cup|cricket|football/,
    'trophy:lift',
    'football+whistle',
    'stadium',
    ['confetti::16', 'trail:football:1'],
  ],
  [/run|marathon|cycl|bike/, 'bicycle:ride', 'medal+shoeprint', 'fields', ['steps:shoeprint:9', 'wind::4']],
  [
    /tree|forest|plant|green|garden/,
    'sapling:grow',
    'leaf+sprout',
    'forest',
    ['fall:leaf:12', 'grass:sprout:20'],
  ],
  [
    /flower|spring|bloom/,
    'bouquet:bloom',
    'tulip+butterfly',
    'garden',
    ['drift:petal:12', 'drift:butterfly:5'],
  ],
  [/water|river|rain|monsoon/, 'bigdrop:drip', 'umbrella+fish', 'lake', ['rain::20', 'ripples::5']],
  [/ocean|sea|beach|whale/, 'whale:breach', 'shell+coral', 'seabed', ['swim:fish:8', 'bubbles::18']],
  [
    /space|moon|star|astronom/,
    'rocket:launch',
    'planet+astronaut',
    'moonland',
    ['stars::40', 'orbit:planet:3'],
  ],
  [/science|research|lab/, 'atom:spin', 'flask+testtube', 'lab', ['orbit:atom:5', 'helix']],
  [
    /tech|digital|data|comput|\bai\b|internet/,
    'brackets:type',
    'cursor+wifi',
    'datacentre',
    ['digits::20', 'circuit::6'],
  ],
  [
    /school|teach|student|learn|exam|graduat/,
    'mortarboard:toss',
    'pencil+book',
    'campus',
    ['fall:pencil:7', 'script::2'],
  ],
  [/child|kid|toy/, 'toytrain:chug', 'balloon+blocks', 'hills', ['rise:balloon:8', 'crayonline::3']],
  [
    /heart|love|kind|care|charit|donat/,
    'handheart:pulse',
    'heart+loveletter',
    'clouds',
    ['rise:heart:12', 'net:heart:9'],
  ],
  [
    /health|doctor|medic|hospital|clinic/,
    'stethoscope:listen',
    'heartpulse+plus',
    'hospital',
    ['ecg::2', 'rise:plus:8'],
  ],
  [/nurs/, 'nurselamp:glow', 'nursecap+heart', 'hospital', ['flames:candle:6', 'ecg::1']],
  [/women|girl|mother/, 'venus:bloom', 'mimosa+heart', 'garden', ['fall:petal:12', 'rings::2']],
  [
    /friend|team|partner|communit/,
    'highfive:clash',
    'friendband+star5',
    'village',
    ['threads::4', 'confetti::12'],
  ],
  [
    /animal|pet|dog|cat\b|wild/,
    'pawprint:stamp',
    'dogface+catface',
    'savanna',
    ['steps:pawprint:10', 'hop:bone:4'],
  ],
  [/bird/, 'dove:fly', 'dovefeather+olive', 'marsh', ['birds:swallow:6', 'fall:dovefeather:7']],
  [/food|harvest|cook|farm/, 'foodbowl:steam', 'carrot+corn', 'fields', ['hop:carrot:4', 'grass:wheat:24']],
  [/peace|unity|human/, 'dove:fly', 'olive+globe', 'clouds', ['birds:dove:7', 'aurora::2']],
  [/travel|tour|holiday/, 'suitcase:roll', 'planeicon+postcard', 'coast', ['trail:planeicon:3', 'clouds::4']],
  [
    /shop|sale|market|store/,
    'shoppingbag:bounce',
    'pricetag+parcel',
    'market',
    ['fall:pricetag:9', 'beams::3'],
  ],
  [
    /anniversar|birthday|launch|founder/,
    'gift:open',
    'balloon+star5',
    'skyline',
    ['fireworks:sphere:2', 'rise:balloon:7'],
  ],
  [/light|lamp|deep/, 'diya:flicker', 'candle+marigold', 'village', ['flames:diya:8', 'embers::24']],
  [/snow|winter|ice/, 'snowflake:spin', 'pine+star5', 'pines', ['snow::50', 'aurora::2']],
  [/summer|sun\b/, 'sunface:rise', 'palm+shell', 'coast', ['sunrise', 'waves::3']],
  [
    /independ|republic|national|freedom|liberat/,
    'star5:shine',
    'dove+laurel',
    'gate',
    ['fireworks:ring:2', 'ribbons::3'],
  ],
];
type Spare = [hero: string, mates: string][];
const SPARE: Record<Category, { heroes: Spare; lands: string[]; layers: string[]; opens: string[] }> = {
  national: {
    heroes: [
      ['torch:flicker', 'star5+laurel'],
      ['bell:ring', 'dove+star5'],
      ['rosette:shine', 'star5+dove'],
    ],
    lands: ['gate', 'columns', 'skyline', 'campus'],
    layers: ['fireworks:ring:2', 'ribbons::3', 'beams::5', 'confetti::18', 'fireworks:willow:2'],
    opens: ['ribbons', 'burst', 'curtain'],
  },
  international: {
    heroes: [
      ['globe:spin', 'dove+olive'],
      ['laurelglobe:shine', 'handshake+star5'],
      ['raisedhands:raise', 'globe+heart'],
    ],
    lands: ['hills', 'clouds', 'coast', 'mountains'],
    layers: ['net:mote:18', 'aurora::3', 'clouds::4', 'orbit:star5:9', 'bokeh::10'],
    opens: ['sweep', 'iris', 'rays'],
  },
  festival: {
    heroes: [
      ['lotus:bloom', 'candle+star5'],
      ['crown:shine', 'star5+bell'],
      ['bell:ring', 'marigold+candle'],
      ['marigold:spin', 'diya+bell'],
    ],
    lands: ['village', 'garden', 'river', 'tents'],
    layers: ['fall:marigold:10', 'embers::26', 'flames:candle:7', 'strings::3', 'swirl:petal:12'],
    opens: ['bloom', 'lights', 'curtain'],
  },
  professional: {
    heroes: [
      ['milestone:shine', 'tick+star5'],
      ['trophy:lift', 'star5+tick'],
      ['handshake:clash', 'tie+tick'],
      ['compass:draw', 'ruler+pencil'],
    ],
    lands: ['office', 'skyline', 'campus', 'bank'],
    layers: ['bars::7', 'net:mote:16', 'gears::4', 'orbit:tick:8', 'geometry::4'],
    opens: ['gantt', 'blueprint', 'tiles'],
  },
  health: {
    heroes: [
      ['heartpulse:beat', 'plus+leaf'],
      ['shield:shine', 'heart+plus'],
      ['calmhead:breathe', 'leaf+heart'],
    ],
    lands: ['hospital', 'lake', 'hills', 'garden'],
    layers: ['ecg::2', 'breath::4', 'rings::3', 'cells::10', 'threads::3'],
    opens: ['pulse', 'breath', 'sweep'],
  },
  community: {
    heroes: [
      ['highfive:clash', 'star5+heart'],
      ['smile:bounce', 'balloon+star5'],
      ['bouquet:bloom', 'heart+butterfly'],
    ],
    lands: ['village', 'market', 'garden', 'hills'],
    layers: ['confetti::16', 'rise:balloon:6', 'bokeh::10', 'threads::4', 'hop:star5:5'],
    opens: ['confetti', 'bounce', 'wave'],
  },
};

function hash(text: string) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0)!, 16777619);
  return n >>> 0;
}
const hsl = (hue: number, s: number, l: number) => {
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

export function designTheme(
  id: string,
  name: string,
  category: Category,
  tone: Tone = 'celebration',
  colour?: string,
): Theme {
  const seed = hash(id);
  const from = <T>(list: T[], salt: number): T => list[(seed >>> salt) % list.length]!;
  const hue = seed % 360;
  const pal: Theme['pal'] = [
    colour ?? hsl(hue, 0.68, 0.38),
    hsl((hue + 150 + ((seed >> 9) % 60)) % 360, 0.55, 0.26),
    hsl((hue + 40) % 360, 0.92, 0.62),
    hsl((hue + 45) % 360, 0.9, 0.93),
  ];
  if (tone === 'solemn')
    return {
      pal: ['#57534e', '#292524', '#d6b98c', '#f5efe6'],
      hero: 'candle:glow',
      with: [],
      land: 'hills',
      layers: ['breath::2', 'embers::8'],
      trim: 'none',
      open: 'fade',
      tap: ['mote'],
    };
  const spare = SPARE[category];
  const word = WORDS.find(([w]) => w.test(name.toLowerCase()));
  const [hero, mates] = word ? [word[1], word[2]] : from(spare.heroes, 3);
  const small = mates.split('+');
  const extra = [from(spare.layers, 5), from(spare.layers, 11)];
  return {
    pal,
    hero,
    with: small,
    land: word ? word[3] : from(spare.lands, 7),
    layers: [...new Set([...(word ? word[4] : []), ...extra])].slice(0, 3),
    trim: (seed >>> 4) % 4 === 0 ? 'bunting' : `hang:${small[(seed >>> 6) % small.length]!}`,
    open: from(spare.opens, 13),
    tap: [...small, 'spark'],
  };
}

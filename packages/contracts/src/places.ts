/**
 * Panels store countries and time zones as members typed or picked them: "IN", "in", "India" or "india", and old
 * time zone names such as Asia/Calcutta. These helpers fold them to one value so counts don't split.
 */
let byName: Map<string, string> | null = null;

function names(): Map<string, string> {
  if (byName) return byName;
  byName = new Map();
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      try {
        const name = dn.of(code);
        if (name && name !== code) byName.set(name.toLowerCase(), code.toLowerCase());
      } catch {
        /* not a region code */
      }
    }
  for (const [n, c] of Object.entries(EXTRA)) byName.set(n, c);
  return byName;
}

/** Other names people use. The panels know the same ones (eventThemes.js), so both sides see the same country. */
const EXTRA: Record<string, string> = {
  usa: 'us',
  'united states of america': 'us',
  america: 'us',
  uk: 'gb',
  england: 'gb',
  scotland: 'gb',
  wales: 'gb',
  'great britain': 'gb',
  uae: 'ae',
  bharat: 'in',
  'south korea': 'kr',
  'north korea': 'kp',
  russia: 'ru',
  'russian federation': 'ru',
  vietnam: 'vn',
  'viet nam': 'vn',
  'hong kong': 'hk',
  macau: 'mo',
  macao: 'mo',
  turkey: 'tr',
  'czech republic': 'cz',
  'ivory coast': 'ci',
  macedonia: 'mk',
  swaziland: 'sz',
  burma: 'mm',
  myanmar: 'mm',
  palestine: 'ps',
  holland: 'nl',
  'cape verde': 'cv',
  'east timor': 'tl',
  "people's republic of china": 'cn',
  'mainland china': 'cn',
};

/** Lower-case ISO 3166-1 alpha-2 for a code or an English country name; the trimmed lower-case text otherwise. */
export function normaliseCountry(v: string | null | undefined): string | null {
  const t = (v ?? '').trim().toLowerCase();
  if (!t) return null;
  if (/^[a-z]{2}$/.test(t)) return t;
  return names().get(t) ?? t;
}

/** English names that mean this code, so a filter on "in" also finds rows stored as "india". */
export function countryAliases(code: string): string[] {
  const c = code.toLowerCase();
  return [...names().entries()].filter(([, v]) => v === c).map(([n]) => n);
}

export const TZ_ALIASES: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'Asia/Dacca': 'Asia/Dhaka',
  'Pacific/Truk': 'Pacific/Chuuk',
};

/** Today's name for an IANA time zone (Asia/Calcutta is Asia/Kolkata). */
export const normaliseTimezone = (tz: string) => TZ_ALIASES[tz] ?? tz;

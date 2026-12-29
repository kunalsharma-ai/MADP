import {
  Accessibility,
  Baby,
  Megaphone,
  Bot,
  Briefcase,
  CalendarDays,
  Car,
  CircleDot,
  Cpu,
  Dumbbell,
  FolderOpen,
  Gamepad2,
  GraduationCap,
  Grid3x3,
  Hash,
  HeartPulse,
  HelpCircle,
  House,
  ListChecks,
  Mail,
  MapPin,
  PawPrint,
  Phone,
  Plane,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Type,
  UserRound,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/** How each answer type looks: a friendly name, an icon and a colour pair. */
export interface TypeMeta {
  kind: 'single' | 'multi' | 'text' | 'number' | 'date' | 'contact' | 'grid' | 'other';
  label: string;
  icon: LucideIcon;
  from: string;
  to: string;
}

const KIND: Record<TypeMeta['kind'], Omit<TypeMeta, 'kind'>> = {
  single: { label: 'Single choice', icon: CircleDot, from: 'var(--v1-soft)', to: 'var(--v1)' },
  multi: { label: 'Multiple choice', icon: ListChecks, from: '#34d399', to: '#059669' },
  text: { label: 'Written answer', icon: Type, from: '#fbbf24', to: '#f97316' },
  number: { label: 'Number', icon: Hash, from: '#38bdf8', to: '#0284c7' },
  date: { label: 'Date', icon: CalendarDays, from: 'var(--v3-soft)', to: 'var(--v3-ink)' },
  contact: { label: 'Contact detail', icon: Phone, from: 'var(--v2-soft)', to: 'var(--v2-ink)' },
  grid: { label: 'Grid', icon: Grid3x3, from: '#2dd4bf', to: '#0d9488' },
  other: { label: 'Other', icon: HelpCircle, from: '#94a3b8', to: '#64748b' },
};

export function kindOf(type: string): TypeMeta['kind'] {
  const t = type.toLowerCase();
  if (['radio', 'select', 'dropdown', 'boolean', 'yesno'].includes(t)) return 'single';
  if (['checkbox', 'multiselect', 'multi'].includes(t)) return 'multi';
  if (['text', 'textarea', 'string'].includes(t)) return 'text';
  if (['number', 'slider', 'range', 'integer'].includes(t)) return 'number';
  if (['date', 'datetime', 'year'].includes(t)) return 'date';
  if (['phone', 'email', 'tel'].includes(t)) return 'contact';
  if (t === 'grid' || t === 'matrix') return 'grid';
  return 'other';
}

export const typeMeta = (type: string): TypeMeta => {
  const kind = kindOf(type);
  return { kind, ...KIND[kind] };
};
export const KINDS = Object.entries(KIND).map(([kind, m]) => ({ kind: kind as TypeMeta['kind'], ...m }));

/** True when the member picks from a list, so the question needs options. */
export const hasChoices = (type: string) => ['single', 'multi', 'grid'].includes(kindOf(type));

/** The folder's icon, from words in its name. */
const FOLDER_ICONS: [RegExp, LucideIcon][] = [
  [/fashion|beauty|cosmetic|style|cloth|personal-care|personal care/, Sparkles],
  [/pet|animal|dog|cat\b/, PawPrint],
  [/parent|child|baby|kid|famil/, Baby],
  [/content|creator|social|influenc|marketing|advert/, Megaphone],
  [/auto|vehicle|(^|[^a-z])cars?([^a-z]|$)|motor|bike/, Car],
  [/travel|air|flight|hotel|trip/, Plane],
  [/^ai$|^ai[-_]|robot|bot/, Bot],
  [/tech|electr|gadget|mobile|computer|it-|software|internet/, Cpu],
  [/health|medic|ailment|disease|doctor|pharma|mho/, HeartPulse],
  [/food|beverage|drink|grocery|cook|diet/, UtensilsCrossed],
  [/financ|bank|money|income|insur|invest|credit/, Wallet],
  [/edu|school|study|college|student/, GraduationCap],
  [/game|gaming|play/, Gamepad2],
  [/shop|retail|brand|purchase|buy/, ShoppingBag],
  [/home|house|household|family|living/, House],
  [/sport|fitness|gym|exercise/, Dumbbell],
  [/media|tv|music|movie|stream|news/, Tv],
  [/job|work|employ|b2b|business|company|profession|occupation|industry/, Briefcase],
  [/^ac|access|disab/, Accessibility],
  [/mail/, Mail],
  [/phone/, Phone],
  [/city|country|state|location|address|region|geo/, MapPin],
  [/age|gender|name|birth|demograph|personal/, UserRound],
  [/slider|scale|rating/, SlidersHorizontal],
];
export const folderIcon = (group: string): LucideIcon =>
  FOLDER_ICONS.find(([re]) => re.test(group))?.[1] ?? FolderOpen;

/** Bright, light-theme friendly pairs for folders, picked by the folder name so each keeps its colour. */
const PALETTE: [string, string][] = [
  ['var(--v1-soft)', 'var(--v1)'],
  ['#34d399', '#059669'],
  ['#fbbf24', '#f97316'],
  ['#38bdf8', '#0284c7'],
  ['var(--v3-soft)', 'var(--v3-ink)'],
  ['var(--v2-soft)', 'var(--v2-ink)'],
  ['#2dd4bf', '#0d9488'],
  ['#fb7185', '#e11d48'],
  ['#facc15', '#ca8a04'],
  ['#60a5fa', '#2563eb'],
];
export function folderTone(group: string): [string, string] {
  let h = 0;
  for (const c of group) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

/** "automotive-mobility" → "Automotive mobility"; short codes like "ai" → "AI". */
export function folderName(group: string) {
  if (group.length <= 3) return group.toUpperCase();
  const s = group.replace(/[-_.]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Plain names for the panel segment codes. Unknown codes are shown as they are. */
const SEGMENTS: Record<string, string> = {
  b2c: 'Consumer',
  b2b: 'Business',
  minor: 'Teen',
  'b2c-minor': 'Teen (consumer)',
  parent: 'Parent form',
};
export const segmentName = (c: string) => SEGMENTS[c] ?? c;
export const isTeen = (c: string) => c.includes('minor');
export const segmentTone = (c: string) =>
  isTeen(c)
    ? 'bg-[var(--p3)] text-[#be185d] ring-[var(--v3-pale)]'
    : c === 'b2b'
      ? 'bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]'
      : c === 'b2c'
        ? 'bg-[#ecfdf5] text-[#047857] ring-[#a7f3d0]'
        : 'bg-surface-2 text-fg-2 ring-border';

/** Languages offered for translations: code and name. Others can still be typed. */
export const LANGUAGES: [string, string][] = [
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['mr', 'Marathi'],
  ['gu', 'Gujarati'],
  ['kn', 'Kannada'],
  ['ml', 'Malayalam'],
  ['pa', 'Punjabi'],
  ['ur', 'Urdu'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['nl', 'Dutch'],
  ['ar', 'Arabic'],
  ['zh', 'Chinese'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['id', 'Indonesian'],
  ['ru', 'Russian'],
  ['tr', 'Turkish'],
];
export const languageName = (code: string) => LANGUAGES.find(([c]) => c === code)?.[1] ?? code;

/** Natural order, so automobile2 comes before automobile10. */
export const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;

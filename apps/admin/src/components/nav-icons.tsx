import {
  Clapperboard,
  Send,
  Bot,
  Power,
  Tags,
  Route,
  FileText,
  LibraryBig,
  ChartColumn,
  Upload,
  Settings2,
  Activity,
  Scale,
  GitCompareArrows,
  UserRoundCheck,
  Dices,
  Mail,
  Workflow,
  Coins,
  Network,
  BadgeCheck,
  FileLock2,
  Hourglass,
  ScanSearch,
  FileSpreadsheet,
  FileCheck2,
  Sparkles,
  Map as MapIcon,
  Globe2,
  LayoutDashboard,
  ListTree,
  PlugZap,
  Cable,
  Layers,
  ShieldCheck,
  Users,
  ListChecks,
  LayoutList,
  IdCard,
  UserCog,
  KeyRound,
  Building2,
  ClipboardList,
  Gauge,
  LifeBuoy,
  MessageSquare,
  BookOpen,
  Gift,
  Flame,
  Sprout,
  FileX2,
  ToggleRight,
  ClipboardCheck,
  BellRing,
  CalendarDays,
  Siren,
  Archive,
  SlidersHorizontal,
  Megaphone,
  Share2,
  Star,
  MessagesSquare,
  PartyPopper,
} from 'lucide-react';
import { NAV } from './nav';

/** The logo of SampConnect, in the place of an icon. */
export function SampConnectLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden fill="none">
      <path
        d="M60 12C90 12 108 30 108 54C108 78 90 94 62 94C56 94 50 93 45 91L22 104L29 85C18 77 12 66 12 54C12 30 30 12 60 12Z"
        fill="#0f6b4f"
        stroke="#fff"
        strokeWidth="6"
      />
      <path
        d="M73 38C69 31 49 30 47 40C45 50 75 49 73 61C71 72 51 72 46 65"
        stroke="#fff"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <circle cx="92" cy="24" r="12" fill="#f5b83d" stroke="#fff" strokeWidth="4" />
    </svg>
  );
}

/** The menu icon of each screen, by the name used in nav.ts. */
export const ICONS = {
  Archive,
  SlidersHorizontal,
  Megaphone,
  Share2,
  Star,
  MessagesSquare,
  PartyPopper,
  Activity,
  CalendarDays,
  Siren,
  ClipboardCheck,
  LayoutDashboard,
  Globe2,
  Users,
  ListChecks,
  LayoutList,
  IdCard,
  ListTree,
  GitCompareArrows,
  PlugZap,
  Cable,
  Layers,
  ShieldCheck,
  Dices,
  UserRoundCheck,
  Mail,
  Workflow,
  Coins,
  Network,
  BadgeCheck,
  FileLock2,
  Hourglass,
  ScanSearch,
  FileSpreadsheet,
  FileCheck2,
  Sparkles,
  Map: MapIcon,
  UserCog,
  KeyRound,
  Building2,
  ClipboardList,
  Gauge,
  LifeBuoy,
  MessageSquare,
  BookOpen,
  Gift,
  Flame,
  Sprout,
  FileX2,
  ToggleRight,
  Scale,
  Clapperboard,
  BellRing,
  Send,
  Bot,
  Power,
  Tags,
  Route,
  FileText,
  LibraryBig,
  ChartColumn,
  Upload,
  Settings2,
  SampConnectLogo,
} as const;

/** One colour pair per screen, so every menu icon has its own tile. Picked from the menu order, stable across renders. */
export const TINTS: [string, string][] = [
  ['var(--v1)', 'var(--v2)'],
  ['var(--v3)', '#f43f5e'],
  ['#f97316', '#f59e0b'],
  ['#10b981', '#14b8a6'],
  ['#0ea5e9', '#3b82f6'],
  ['var(--v2)', 'var(--v2b)'],
  ['#eab308', '#f97316'],
  ['#06b6d4', '#10b981'],
  ['#ef4444', '#f97316'],
  ['#3b82f6', 'var(--v1)'],
];
const ORDER = NAV.flatMap((g) => g.items.map((i) => i.href));
export function tintFor(href: string): [string, string] {
  const i = ORDER.indexOf(href);
  return TINTS[(i < 0 ? 0 : i) % TINTS.length]!;
}

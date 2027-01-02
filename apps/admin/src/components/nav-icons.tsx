import { useId } from 'react';
import {
  Clapperboard,
  Send,
  Bot,
  Power,
  Tags,
  Route,
  FileText,
  LibraryBig,
  Languages,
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
  GraduationCap,
  HeartHandshake,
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
  Newspaper,
  BriefcaseBusiness,
  Radio,
  Trophy,
  PartyPopper,
} from 'lucide-react';
import { NAV } from './nav';

/** The logo of SampConnect, two people linking arms, in the place of an icon. */
export function SampConnectLogo({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="24" y1="16" x2="62" y2="96">
          <stop stopColor="#2bdca6" />
          <stop offset="1" stopColor="#0a8060" />
        </linearGradient>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1="52" y1="16" x2="98" y2="92">
          <stop stopColor="#ffcb52" />
          <stop offset="1" stopColor="#ff8a2e" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="34" fill="#fff" />
      <g transform="translate(12 15.2) scale(.8)" strokeWidth="13" strokeLinecap="round">
        <path d="M45 57V59A29 29 0 0 0 103 59V57" stroke={`url(#${id}r)`} />
        <circle cx="79" cy="31" r="13" fill={`url(#${id}r)`} />
        <path d="M17 57V59A29 29 0 0 0 75 59V57" stroke={`url(#${id}l)`} />
        <circle cx="41" cy="31" r="13" fill={`url(#${id}l)`} />
      </g>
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
  Newspaper,
  BriefcaseBusiness,
  Radio,
  Trophy,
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
  GraduationCap,
  HeartHandshake,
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
  Languages,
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

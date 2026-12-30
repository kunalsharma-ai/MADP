import type { Permission, SessionUser } from '@madp/contracts';
import { screenState } from '../lib/access';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  permission: Permission;
  /** Works in the brand picked in the switcher; shown when the admin holds the permission on that brand. */
  brandScoped?: boolean;
  /** Pages shown as tabs of this entry: they light it up in the menu and are found in the command palette. */
  tabs?: NavTab[];
}
export interface NavTab {
  key: string;
  href: string;
  label: string;
  permission: Permission;
  /** Shows several panels at once: any one brand with the permission is enough. */
  anyBrand?: boolean;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** One Audience screen with tabs instead of three menu entries (Kunal, 28 Dec 2026). */
export const AUDIENCE_TABS: NavTab[] = [
  { key: 'people', href: '/audience', label: 'Count people', permission: 'audience.counts.read' },
  { key: 'segments', href: '/audience-segments', label: 'Segments', permission: 'connectors.read' },
  { key: 'geo', href: '/geo', label: 'Geography & overlap', permission: 'audience.counts.read' },
  {
    key: 'duplicates',
    href: '/audience/duplicates',
    label: 'Duplicates',
    permission: 'members.read',
    anyBrand: true,
  },
];
/** Rewards & Benefits of SampConnect: one menu entry, five tabs (every SampConnect screen is in one group). */
export const BENEFIT_TABS: NavTab[] = [
  { key: 'dashboard', href: '/benefits', label: 'Dashboard', permission: 'benefits.read' },
  { key: 'rewards', href: '/benefits/rewards', label: 'Vouchers & offers', permission: 'benefits.read' },
  { key: 'games', href: '/benefits/games', label: 'Scratch cards & wheels', permission: 'benefits.read' },
  { key: 'orders', href: '/benefits/orders', label: 'Requests & history', permission: 'benefits.read' },
  { key: 'settings', href: '/benefits/settings', label: 'Settings', permission: 'benefits.read' },
];
export const canOpen = (
  t: NavTab,
  me: Pick<SessionUser, 'permissions' | 'brandPermissions' | 'sections'>,
): boolean =>
  screenState(me, t.href, t.permission, null) === 'open' ||
  (!!t.anyBrand &&
    Object.keys(me.brandPermissions).some((b) => screenState(me, t.href, t.permission, b) === 'open'));

/** Built screens only. Planned screens are listed separately with their milestone, never as working links. */
export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { href: '/', label: 'Executive dashboard', icon: 'LayoutDashboard', permission: 'dashboard.read' },
      {
        href: '/activity',
        label: 'Live activity',
        icon: 'Activity',
        permission: 'members.read',
        brandScoped: true,
      },
      {
        href: '/daily-summary',
        label: 'Daily summary',
        icon: 'CalendarDays',
        permission: 'members.read',
        brandScoped: true,
      },
      {
        href: '/alert-rules',
        label: 'Alert rules',
        icon: 'Siren',
        permission: 'members.read',
        brandScoped: true,
      },
      { href: '/insights', label: 'AI insights', icon: 'Sparkles', permission: 'insights.read' },
      { href: '/reports', label: 'Reports & exports', icon: 'FileSpreadsheet', permission: 'reports.read' },
      {
        href: '/downloads',
        label: 'Download approvals',
        icon: 'FileCheck2',
        permission: 'dashboard.read',
        brandScoped: true,
      },
    ],
  },
  {
    label: 'Audience',
    items: [
      {
        href: '/audience',
        label: 'Audience',
        icon: 'Globe2',
        permission: 'audience.counts.read',
        tabs: AUDIENCE_TABS,
      },
      { href: '/panellists', label: 'Panellist directory', icon: 'Users', permission: 'panellists.read' },
      { href: '/identity', label: 'Identity review', icon: 'UserRoundCheck', permission: 'identity.review' },
      {
        href: '/participation',
        label: 'Survey participation',
        icon: 'ClipboardCheck',
        permission: 'loyalty.read',
      },
    ],
  },
  {
    label: 'Panel',
    items: [
      { href: '/members', label: 'Members', icon: 'IdCard', permission: 'members.read', brandScoped: true },
      {
        href: '/members/archive',
        label: 'Archive',
        icon: 'Archive',
        permission: 'members.read',
        brandScoped: true,
      },
      { href: '/profiles', label: 'Profiles', icon: 'LayoutList', permission: 'qb.read', brandScoped: true },
      {
        href: '/profile-prompt',
        label: 'Profile pop-up',
        icon: 'BellRing',
        permission: 'qb.read',
        brandScoped: true,
      },
      {
        href: '/special-events',
        label: 'Special events',
        icon: 'PartyPopper',
        permission: 'dashboard.read',
      },
      {
        href: '/segments',
        label: 'Segments & audiences',
        icon: 'Users',
        permission: 'members.read',
        brandScoped: true,
      },
      {
        href: '/surveys',
        label: 'Surveys',
        icon: 'ClipboardList',
        permission: 'surveys.read',
        brandScoped: true,
      },
      {
        href: '/social-rewards',
        label: 'Social rewards',
        icon: 'Megaphone',
        permission: 'members.read',
        brandScoped: true,
      },
      {
        href: '/social-follows',
        label: 'Social follows',
        icon: 'Share2',
        permission: 'members.read',
        brandScoped: true,
      },
      {
        href: '/ratings',
        label: 'Ratings',
        icon: 'Star',
        permission: 'members.read',
        brandScoped: true,
      },
      { href: '/rewards', label: 'Rewards', icon: 'Gift', permission: 'rewards.manage', brandScoped: true },
      {
        href: '/prize-machines',
        label: 'Prize machines',
        icon: 'Dices',
        permission: 'rewards.manage',
        brandScoped: true,
      },
      {
        href: '/engagement',
        label: 'Engagement',
        icon: 'Flame',
        permission: 'content.manage',
        brandScoped: true,
      },
      { href: '/teens', label: 'Teen Panel', icon: 'Sprout', permission: 'teen.read', brandScoped: true },
      {
        href: '/teens/registrations',
        label: 'Teen registrations',
        icon: 'UserRoundCheck',
        permission: 'teen.read',
        brandScoped: true,
      },
      {
        href: '/data-requests',
        label: 'Data requests',
        icon: 'FileX2',
        permission: 'data_requests.manage',
        brandScoped: true,
      },
    ],
  },
  /** See, edit, then build: the three question screens in the order they are used (Kunal, 28 Dec 2026). */
  {
    label: 'Questions',
    items: [
      { href: '/questions', label: 'Question registry', icon: 'ListTree', permission: 'questions.read' },
      {
        href: '/question-bank',
        label: 'Question bank',
        icon: 'ListChecks',
        permission: 'qb.read',
        brandScoped: true,
      },
      {
        href: '/questionnaires',
        label: 'Questionnaire builder',
        icon: 'ListTree',
        permission: 'qb.read',
        brandScoped: true,
      },
    ],
  },
  /** Points, scores and badges a member is trusted with, kept together (Kunal, 28 Dec 2026). */
  {
    label: 'Quality & trust',
    items: [
      {
        href: '/points',
        label: 'Points approvals',
        icon: 'Coins',
        permission: 'points.read',
        brandScoped: true,
      },
      {
        href: '/quality',
        label: 'Quality & referrals',
        icon: 'Gauge',
        permission: 'quality.manage',
        brandScoped: true,
      },
      {
        href: '/quality-thresholds',
        label: 'Quality thresholds',
        icon: 'SlidersHorizontal',
        permission: 'quality.manage',
        brandScoped: true,
      },
      {
        href: '/experts',
        label: 'Expert verification',
        icon: 'BadgeCheck',
        permission: 'quality.manage',
        brandScoped: true,
      },
    ],
  },
  {
    label: 'Support',
    items: [
      {
        href: '/tickets',
        label: 'Ticket desk',
        icon: 'LifeBuoy',
        permission: 'support.read',
        brandScoped: true,
      },
      {
        href: '/team-chat',
        label: 'Team chat',
        icon: 'MessagesSquare',
        permission: 'support.read',
        brandScoped: true,
      },
      {
        href: '/connect-support',
        label: 'SampConnect support',
        icon: 'SampConnectLogo',
        permission: 'support.read',
        brandScoped: true,
        tabs: [
          {
            key: 'chats',
            href: '/connect-support',
            label: 'SampConnect support',
            permission: 'support.read',
            anyBrand: true,
          },
          {
            key: 'everybody',
            href: '/connect-support/everybody',
            label: 'SampConnect message to everybody',
            permission: 'connect.manage',
            anyBrand: true,
          },
        ],
      },
      {
        href: '/connect-grievances',
        label: 'SampConnect complaints',
        icon: 'Scale',
        permission: 'connect.moderate',
        brandScoped: true,
      },
      {
        href: '/messages',
        label: 'Portal messages',
        icon: 'MessageSquare',
        permission: 'support.read',
        brandScoped: true,
      },
      {
        href: '/help-centre',
        label: 'Help centre',
        icon: 'BookOpen',
        permission: 'content.manage',
        brandScoped: true,
      },
      {
        href: '/content',
        label: 'Site & legal pages',
        icon: 'Scale',
        permission: 'content.manage',
        brandScoped: true,
      },
      {
        href: '/site-videos',
        label: 'Site videos',
        icon: 'Clapperboard',
        permission: 'content.manage',
        brandScoped: true,
      },
    ],
  },
  {
    label: 'SampConnect',
    items: [
      // Everyone on the team has it, whatever their role; the permission here is one every role holds.
      {
        href: '/connect/open',
        label: 'SampConnect',
        icon: 'SampConnectLogo',
        permission: 'dashboard.read',
        brandScoped: true,
      },
      { href: '/connect', label: 'SampConnect control', icon: 'SampConnectLogo', permission: 'connect.read' },
      { href: '/connect-access', label: 'SAM Connect access', icon: 'Globe2', permission: 'connect.read' },
      {
        href: '/benefits',
        label: 'Rewards & benefits',
        icon: 'Gift',
        permission: 'benefits.read',
        tabs: BENEFIT_TABS,
      },
    ],
  },
  {
    label: 'Digital library',
    items: [
      { href: '/library', label: 'Library dashboard', icon: 'LibraryBig', permission: 'library.read' },
      { href: '/library/books', label: 'Books', icon: 'BookOpen', permission: 'library.read' },
      { href: '/library/upload', label: 'Upload books', icon: 'Upload', permission: 'library.manage' },
      {
        href: '/library/categories',
        label: 'Genres & collections',
        icon: 'Tags',
        permission: 'library.read',
      },
      { href: '/library/languages', label: 'Languages', icon: 'Globe2', permission: 'library.read' },
      {
        href: '/library/template',
        label: 'Upload template',
        icon: 'SlidersHorizontal',
        permission: 'library.read',
      },
      { href: '/library/reports', label: 'Reported books', icon: 'Megaphone', permission: 'library.read' },
      {
        href: '/library/history',
        label: 'Library history',
        icon: 'ClipboardList',
        permission: 'library.read',
      },
    ],
  },
  {
    label: 'Automated support',
    items: [
      {
        href: '/auto-support',
        label: 'Support inbox',
        icon: 'Bot',
        permission: 'support.read',
        brandScoped: true,
      },
      {
        href: '/auto-support/control',
        label: 'Automation control',
        icon: 'Power',
        permission: 'support.read',
      },
      { href: '/auto-support/bank', label: 'Intents & keywords', icon: 'Tags', permission: 'support.read' },
      { href: '/auto-support/rules', label: 'Support rules', icon: 'Route', permission: 'support.read' },
      {
        href: '/auto-support/templates',
        label: 'Reply templates',
        icon: 'FileText',
        permission: 'support.read',
      },
      {
        href: '/auto-support/faq',
        label: 'Help Centre answers',
        icon: 'LibraryBig',
        permission: 'support.read',
      },
      {
        href: '/auto-support/limits',
        label: 'Auto-action limits',
        icon: 'Gauge',
        permission: 'support.read',
      },
      {
        href: '/auto-support/reports',
        label: 'Support reports',
        icon: 'ChartColumn',
        permission: 'support.read',
      },
      {
        href: '/auto-support/import',
        label: 'Import & launch check',
        icon: 'Upload',
        permission: 'support.manage',
      },
      {
        href: '/auto-support/settings',
        label: 'Support settings',
        icon: 'Settings2',
        permission: 'support.read',
      },
    ],
  },
  {
    label: 'Data',
    items: [
      {
        href: '/mappings',
        label: 'Mapping workbench',
        icon: 'GitCompareArrows',
        permission: 'mappings.review',
      },
      {
        href: '/freshness',
        label: 'Profile freshness',
        icon: 'Hourglass',
        permission: 'audience.counts.read',
      },
      {
        href: '/verification',
        label: 'Verification & quality',
        icon: 'ScanSearch',
        permission: 'verification.read',
      },
      { href: '/connectors', label: 'Connectors & sync', icon: 'PlugZap', permission: 'connectors.read' },
      { href: '/panels', label: 'Panels', icon: 'Layers', permission: 'connectors.read' },
      { href: '/networks', label: 'Networks', icon: 'Network', permission: 'connectors.read' },
      {
        href: '/panel-connections',
        label: 'Panel connections',
        icon: 'Cable',
        permission: 'connectors.read',
      },
    ],
  },
  {
    label: 'Engagement',
    items: [
      {
        href: '/communications',
        label: 'Engagement studio',
        icon: 'Mail',
        permission: 'communications.read',
      },
      {
        href: '/communications/mailers',
        label: 'Mailer library',
        icon: 'LayoutList',
        permission: 'communications.read',
      },
      {
        href: '/communications/automations',
        label: 'Lifecycle automations',
        icon: 'Workflow',
        permission: 'communications.read',
      },
      {
        href: '/communications/sending',
        label: 'Sending control',
        icon: 'Send',
        permission: 'communications.read',
      },
      {
        href: '/communications/reminders',
        label: 'Auto reminders',
        icon: 'BellRing',
        permission: 'communications.read',
        brandScoped: true,
      },
    ],
  },
  {
    label: 'Loyalty',
    items: [{ href: '/loyalty', label: 'Loyalty ledger', icon: 'Coins', permission: 'loyalty.read' }],
  },
  {
    label: 'Supply360',
    items: [
      {
        href: '/supply360',
        label: 'Supply360 console',
        icon: 'Network',
        permission: 'service_clients.manage',
      },
    ],
  },
  {
    label: 'Governance',
    items: [
      { href: '/consent', label: 'Consent & preferences', icon: 'BadgeCheck', permission: 'consent.read' },
      { href: '/privacy', label: 'Privacy requests', icon: 'FileLock2', permission: 'privacy.read' },
      {
        href: '/audit',
        label: 'Security audit',
        icon: 'ShieldCheck',
        permission: 'audit.read',
        brandScoped: true,
      },
      { href: '/users', label: 'Users', icon: 'UserCog', permission: 'admins.manage' },
      { href: '/sessions', label: 'Sessions & tokens', icon: 'KeyRound', permission: 'admins.manage' },
      {
        href: '/brands',
        label: 'Brands & settings',
        icon: 'Building2',
        permission: 'brands.manage',
        brandScoped: true,
      },
      {
        href: '/switches',
        label: 'Feature switches',
        icon: 'ToggleRight',
        permission: 'switches.read',
        brandScoped: true,
      },
    ],
  },
];

export const PLANNED: { label: string; milestone: string }[] = [];

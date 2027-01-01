import {
  SECTIONS,
  allActions,
  permissionsOf,
  type AccessAction,
  type AccessMatrix,
  type PanelCode,
  type Permission,
  type SectionKey,
} from '@madp/contracts';

/** Rights over accounts, sign-ins, panels and money switches stay out of the ready-made roles. */
const OWNER_SECTIONS: SectionKey[] = ['users', 'sessions', 'brands', 'switches', 'downloads'];
/** Parts of the first "SampConnect control"; migration 0066 gave each of them what that section had. */
const CONNECT_PARTS: SectionKey[] = [
  'connect',
  'connect_people',
  'connect_panels',
  'connect_posts',
  'connect_profiles',
  'connect_jobs',
  'connect_games',
  'connect_settings',
];
/** Added after migration 0060: hidden in the ready-made roles until a Super Admin ticks them. */
const LATER_SECTIONS: SectionKey[] = [
  'connect_grievances',
  'connect_broadcast',
  'connect_news',
  'connect_ready',
  'connect_legal',
  'connect_notifications',
  'connect_access',
  'connect_security',
  'connect_duplicates',
  'connect_reports',
  'connect_log',
  'connect_live',
  'library',
  'library_categories',
  'library_languages',
  'library_template',
  'library_reports',
  'library_history',
  'language_universe',
  'language_review',
  'language_files',
  'language_reports',
  'language_history',
  'benefits',
  'benefits_rewards',
  'benefits_games',
  'benefits_orders',
  'benefits_rules',
  'benefits_ranks',
  'benefits_settings',
];

type Rule = AccessAction[] | 'all';
function matrix(pick: (s: (typeof SECTIONS)[number]) => Rule | null): AccessMatrix {
  const sections: AccessMatrix['sections'] = {};
  for (const s of SECTIONS) {
    const rule = [...OWNER_SECTIONS, ...LATER_SECTIONS].includes(s.key) ? null : pick(s);
    if (!rule) continue;
    sections[s.key] = rule === 'all' ? allActions(s.key) : rule.filter((a) => s.actions[a]);
  }
  return { sections, locked: [], special: [] };
}
const some =
  (rule: Rule, ...keys: SectionKey[]) =>
  (s: (typeof SECTIONS)[number]) =>
    keys.includes(s.key) ? rule : null;

/** Everything one panel needs. Screens that add all panels together need every panel, so they are left out. */
const panelManager = matrix((s) => (s.scope === 'all' ? null : 'all'));

export interface SectionRole {
  name: string;
  description: string;
  access: AccessMatrix;
  defaultBrands: PanelCode[] | null;
}

/**
 * The ready-made roles Kunal asked for on 29 Dec 2026, section by section. Migration 0060 adds them once; after that the
 * database is the source and they are edited in Users like any other role. A section added to MADP later is hidden for
 * them until someone ticks it.
 */
export const SECTION_ROLES: Record<string, SectionRole> = {
  operations_manager: {
    name: 'Operations Manager',
    description: 'Runs the daily work on every panel. No users, sign-in rules, brand settings or switches.',
    access: matrix((s) =>
      // The SampConnect key, accounts and rules stay with a Super Admin until someone ticks them.
      s.superAdminOnly ? ['view'] : CONNECT_PARTS.includes(s.key) ? ['view'] : 'all',
    ),
    defaultBrands: null,
  },
  t2o_manager: {
    name: 'T2O Manager',
    description: 'Everything Turn2Opinion needs, and nothing of the other panels.',
    access: panelManager,
    defaultBrands: ['t2o'],
  },
  mho_manager: {
    name: 'MHO Manager',
    description:
      'Everything MyHealthOpinions needs, and nothing of the other panels. Health answers stay hidden.',
    access: panelManager,
    defaultBrands: ['mho'],
  },
  mfr_manager: {
    name: 'MFR Manager',
    description: 'Everything MyFrequentRewards needs, and nothing of the other panels.',
    access: panelManager,
    defaultBrands: ['mfr'],
  },
  reporting_manager: {
    name: 'Reporting Manager',
    description: 'Dashboards, counts and reports, with downloads. Changes nothing.',
    access: matrix(
      some(
        ['view', 'export'],
        'dashboard',
        'activity',
        'daily_summary',
        'insights',
        'reports',
        'audience',
        'geography',
        'participation',
        'freshness',
        'verification',
        'support_reports',
        'loyalty',
        'sampconnect',
      ),
    ),
    defaultBrands: null,
  },
  standard_member: {
    name: 'Standard Member',
    description: 'Looks at the main screens. Changes and downloads nothing.',
    access: matrix(
      some(
        ['view'],
        'dashboard',
        'activity',
        'daily_summary',
        'audience',
        'questions',
        'surveys',
        'sampconnect',
      ),
    ),
    defaultBrands: null,
  },
};

export const rolePermissions = (m: AccessMatrix): Permission[] =>
  [
    ...new Set([
      ...m.special,
      ...Object.entries(m.sections).flatMap(([k, a]) =>
        (m.locked as string[]).includes(k) ? [] : permissionsOf(k, a ?? []),
      ),
    ]),
  ].sort();

import { z } from 'zod';
import { Permission } from './auth.js';
import { AccessAction, type SectionAccess } from './section-shape.js';

export { AccessAction, type SectionAccess };

/**
 * What an admin may do, section by section (Kunal, 29 Dec 2026). One entry for each screen in the menu. A section lists
 * the actions it has, and each action lists the permissions the API needs for it, so choosing rights per section never
 * needs a developer. Rights are enforced in the API (auth.guard.ts); the menu only follows them.
 */

export interface SectionDef {
  key: string;
  group: string;
  label: string;
  /** Screens of this section: a path and everything below it, the longest match wins. */
  paths: string[];
  /**
   * `brand`: works in the panel picked at the top. `any`: shows the admin's own panels side by side. `all`: adds every
   * panel together, so it opens only for an admin who has it on every panel.
   */
  scope: 'brand' | 'any' | 'all';
  /** Changes here are only for Super Admins, whatever rights are ticked. */
  superAdminOnly?: boolean;
  actions: Partial<Record<AccessAction, Permission[]>>;
}

const DEFS = [
  {
    key: 'dashboard',
    group: 'Overview',
    label: 'Executive dashboard',
    paths: ['/'],
    scope: 'all',
    actions: { view: ['dashboard.read'] },
  },
  {
    key: 'activity',
    group: 'Overview',
    label: 'Live activity',
    paths: ['/activity'],
    scope: 'any',
    actions: { view: ['loyalty.read', 'members.read'], export: ['export.read'] },
  },
  {
    key: 'daily_summary',
    group: 'Overview',
    label: 'Daily summary',
    paths: ['/daily-summary'],
    scope: 'any',
    actions: { view: ['members.read'] },
  },
  {
    key: 'alert_rules',
    group: 'Overview',
    label: 'Alert rules',
    paths: ['/alert-rules'],
    scope: 'any',
    actions: {
      view: ['members.read'],
      create: ['members.read'],
      edit: ['members.read'],
      delete: ['members.read'],
    },
  },
  {
    key: 'insights',
    group: 'Overview',
    label: 'AI insights',
    paths: ['/insights'],
    scope: 'brand',
    actions: { view: ['insights.read'], manage: ['insights.review'] },
  },
  {
    key: 'reports',
    group: 'Overview',
    label: 'Reports & exports',
    paths: ['/reports'],
    scope: 'brand',
    actions: { view: ['reports.read'], export: ['export.read', 'reports.read'] },
  },
  {
    key: 'downloads',
    group: 'Overview',
    label: 'Download approvals',
    paths: ['/downloads'],
    scope: 'any',
    actions: { view: [], manage: ['export.approve'] },
  },
  {
    key: 'audience',
    group: 'Audience',
    label: 'Count people',
    paths: ['/audience'],
    scope: 'all',
    actions: {
      view: ['audience.counts.read', 'communications.read', 'questions.read'],
      create: ['audience.counts.read', 'communications.manage'],
      delete: ['audience.counts.read'],
      export: ['export.read'],
    },
  },
  {
    key: 'audience_segments',
    group: 'Audience',
    label: 'Audience segments',
    paths: ['/audience-segments'],
    scope: 'all',
    superAdminOnly: true,
    actions: {
      view: ['audience.counts.read', 'connectors.read'],
      create: ['connectors.read'],
      edit: ['connectors.read'],
      delete: ['connectors.read'],
      manage: ['connectors.read'],
      export: ['export.read'],
    },
  },
  {
    key: 'geography',
    group: 'Audience',
    label: 'Geography & overlap',
    paths: ['/geo'],
    scope: 'all',
    actions: { view: ['audience.counts.read'], create: ['audience.counts.read'], export: ['export.read'] },
  },
  {
    key: 'duplicates',
    group: 'Audience',
    label: 'Duplicate members',
    paths: ['/audience/duplicates', '/members/duplicates'],
    scope: 'brand',
    actions: {
      view: ['identity.review', 'members.read'],
      manage: ['members.read', 'members.status'],
      export: ['export.read'],
    },
  },
  {
    key: 'panellists',
    group: 'Audience',
    label: 'Panellist directory',
    paths: ['/panellists'],
    scope: 'all',
    actions: {
      view: ['communications.read', 'loyalty.read', 'panellists.read'],
      manage: ['verification.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'identity',
    group: 'Audience',
    label: 'Identity review',
    paths: ['/identity'],
    scope: 'all',
    actions: { view: ['identity.review'], manage: ['identity.review'] },
  },
  {
    key: 'participation',
    group: 'Audience',
    label: 'Survey participation',
    paths: ['/participation'],
    scope: 'all',
    actions: { view: ['loyalty.read'], export: ['export.read'] },
  },
  {
    key: 'members',
    group: 'Panel',
    label: 'Members',
    paths: ['/members'],
    scope: 'brand',
    actions: {
      view: ['members.read', 'points.read'],
      edit: ['members.edit'],
      delete: ['members.edit', 'members.status', 'privacy.execute'],
      manage: [
        'members.edit',
        'members.read',
        'members.resend_email',
        'members.status',
        'points.adjust',
        'quality.manage',
        'segments.manage',
      ],
      export: ['export.read', 'members.read'],
    },
  },
  {
    key: 'archive',
    group: 'Panel',
    label: 'Archive',
    paths: ['/members/archive'],
    scope: 'brand',
    actions: {
      view: ['members.read'],
      delete: ['members.status', 'privacy.execute'],
      manage: ['members.status'],
    },
  },
  {
    key: 'profiles',
    group: 'Panel',
    label: 'Profiles',
    paths: ['/profiles'],
    scope: 'brand',
    actions: {
      view: ['members.read', 'qb.read'],
      create: ['profiles.manage'],
      edit: ['profiles.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'profile_popup',
    group: 'Panel',
    label: 'Profile pop-up',
    paths: ['/profile-prompt'],
    scope: 'brand',
    actions: { view: ['qb.read'], edit: ['profiles.manage'] },
  },
  {
    key: 'special_events',
    group: 'Panel',
    label: 'Special events',
    paths: ['/special-events'],
    scope: 'all',
    actions: {
      view: ['dashboard.read'],
      create: ['content.manage'],
      edit: ['content.manage'],
      delete: ['content.manage'],
      manage: ['content.manage'],
    },
  },
  {
    key: 'segments',
    group: 'Panel',
    label: 'Segments & audiences',
    paths: ['/segments'],
    scope: 'brand',
    actions: {
      view: ['members.read'],
      create: ['segments.manage'],
      edit: ['segments.manage'],
      delete: ['segments.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'surveys',
    group: 'Panel',
    label: 'Surveys',
    paths: ['/surveys'],
    scope: 'brand',
    actions: {
      view: ['members.read', 'qb.read', 'surveys.read'],
      create: ['surveys.manage'],
      edit: ['surveys.manage'],
      delete: ['surveys.manage'],
      manage: ['invitations.send', 'surveys.manage', 'surveys.read'],
      export: ['export.read'],
    },
  },
  {
    key: 'social_rewards',
    group: 'Panel',
    label: 'Social rewards',
    paths: ['/social-rewards'],
    scope: 'brand',
    actions: { view: ['members.read'], manage: ['points.adjust'], export: ['export.read'] },
  },
  {
    key: 'social_follows',
    group: 'Panel',
    label: 'Social follows',
    paths: ['/social-follows'],
    scope: 'brand',
    actions: { view: ['members.read'], manage: ['points.adjust'], export: ['export.read'] },
  },
  {
    key: 'ratings',
    group: 'Panel',
    label: 'Ratings',
    paths: ['/ratings'],
    scope: 'brand',
    actions: { view: ['members.read'], manage: ['content.manage'], export: ['export.read'] },
  },
  {
    key: 'rewards',
    group: 'Panel',
    label: 'Rewards',
    paths: ['/rewards'],
    scope: 'brand',
    actions: {
      view: ['redemptions.manage', 'rewards.manage'],
      create: ['rewards.manage'],
      edit: ['rewards.manage'],
      delete: ['rewards.manage'],
      manage: ['redemptions.manage', 'rewards.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'prize_machines',
    group: 'Panel',
    label: 'Prize machines',
    paths: ['/prize-machines'],
    scope: 'brand',
    actions: { view: ['rewards.manage'], edit: ['rewards.manage'], export: ['export.read'] },
  },
  {
    key: 'engagement',
    group: 'Panel',
    label: 'Engagement',
    paths: ['/engagement'],
    scope: 'brand',
    actions: {
      view: ['content.manage', 'teen.review'],
      create: ['content.manage'],
      edit: ['content.manage'],
      delete: ['content.manage'],
      manage: ['content.manage', 'teen.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'teens',
    group: 'Panel',
    label: 'Teen Panel',
    paths: ['/teens'],
    scope: 'brand',
    actions: { view: ['teen.read'], manage: ['segments.manage', 'teen.review'], export: ['export.read'] },
  },
  {
    key: 'parents',
    group: 'Panel',
    label: 'Parents',
    paths: ['/parents'],
    scope: 'brand',
    actions: {
      view: ['teen.read'],
      manage: ['communications.approve', 'teen.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'students',
    group: 'Panel',
    label: 'Students',
    paths: ['/students'],
    scope: 'brand',
    actions: {
      view: ['members.read'],
      edit: ['qb.edit'],
      manage: ['qb.publish'],
      export: ['export.read'],
    },
  },
  {
    key: 'teen_surveys',
    group: 'Panel',
    label: 'Teens & surveys',
    paths: ['/teens/surveys'],
    scope: 'brand',
    actions: { view: ['teen.read'], manage: ['teen.review'], export: ['export.read'] },
  },
  {
    key: 'teen_registrations',
    group: 'Panel',
    label: 'Teen registrations',
    paths: ['/teens/registrations'],
    scope: 'brand',
    actions: {
      view: ['teen.read'],
      edit: ['teen.review'],
      manage: ['communications.approve', 'teen.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'data_requests',
    group: 'Panel',
    label: 'Data requests',
    paths: ['/data-requests'],
    scope: 'brand',
    actions: {
      view: ['data_requests.manage'],
      manage: ['data_requests.manage', 'members.status', 'privacy.execute'],
      export: ['export.read'],
    },
  },
  {
    key: 'questions',
    group: 'Questions',
    label: 'Question registry',
    paths: ['/questions'],
    scope: 'all',
    actions: {
      view: ['qb.read', 'questions.read'],
      create: ['qb.edit'],
      edit: ['qb.edit'],
      manage: ['mappings.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'question_bank',
    group: 'Questions',
    label: 'Question bank',
    paths: ['/question-bank'],
    scope: 'brand',
    actions: {
      view: ['qb.read'],
      create: ['qb.edit'],
      edit: ['qb.edit'],
      delete: ['qb.edit'],
      manage: ['qb.edit', 'qb.publish'],
      export: ['export.read', 'qb.read'],
    },
  },
  {
    key: 'questionnaires',
    group: 'Questions',
    label: 'Questionnaire builder',
    paths: ['/questionnaires'],
    scope: 'brand',
    actions: {
      view: ['qb.read'],
      create: ['qb.edit'],
      edit: ['qb.edit'],
      delete: ['qb.edit'],
      manage: ['qb.edit', 'qb.publish'],
      export: ['export.read'],
    },
  },
  {
    key: 'points',
    group: 'Quality & trust',
    label: 'Points approvals',
    paths: ['/points'],
    scope: 'brand',
    actions: { view: ['points.read'], manage: ['payouts.approve', 'points.adjust'], export: ['export.read'] },
  },
  {
    key: 'quality',
    group: 'Quality & trust',
    label: 'Quality & referrals',
    paths: ['/quality'],
    scope: 'brand',
    actions: { view: ['members.read', 'quality.manage'], export: ['export.read'] },
  },
  {
    key: 'quality_thresholds',
    group: 'Quality & trust',
    label: 'Quality thresholds',
    paths: ['/quality-thresholds'],
    scope: 'brand',
    actions: { view: ['members.read'], edit: ['quality.manage'], manage: ['quality.manage'] },
  },
  {
    key: 'experts',
    group: 'Quality & trust',
    label: 'Expert verification',
    paths: ['/experts'],
    scope: 'brand',
    actions: {
      view: ['members.read', 'quality.manage'],
      manage: ['quality.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'tickets',
    group: 'Support',
    label: 'Ticket desk',
    paths: ['/tickets'],
    scope: 'brand',
    actions: { view: ['support.read'], edit: ['support.reply'], export: ['export.read'] },
  },
  {
    key: 'team_chat',
    group: 'Support',
    label: 'Team chat',
    paths: ['/team-chat'],
    scope: 'brand',
    actions: { view: ['support.read'], edit: ['support.reply'] },
  },
  {
    key: 'connect_support',
    group: 'SampConnect',
    label: 'SampConnect support',
    paths: ['/connect-support'],
    scope: 'brand',
    actions: { view: ['support.read'], edit: ['support.reply'] },
  },
  {
    // One message to all members of a panel: only for admins somebody gives this right.
    key: 'connect_broadcast',
    group: 'SampConnect',
    label: 'SampConnect message to everybody',
    paths: ['/connect-support/everybody'],
    scope: 'brand',
    actions: { view: ['connect.manage'], create: ['connect.manage'], delete: ['connect.manage'] },
  },
  {
    // What members write to the Grievance Officer: not for every support agent.
    key: 'connect_grievances',
    group: 'SampConnect',
    label: 'SampConnect complaints',
    paths: ['/connect-grievances'],
    scope: 'brand',
    actions: { view: ['connect.moderate'], edit: ['connect.moderate'] },
  },
  {
    key: 'messages',
    group: 'Support',
    label: 'Portal messages',
    paths: ['/messages'],
    scope: 'brand',
    actions: {
      view: ['members.read', 'qb.read', 'support.read'],
      create: ['messages.send'],
      edit: ['messages.send'],
      delete: ['messages.send'],
      manage: ['messages.send'],
      export: ['export.read'],
    },
  },
  {
    key: 'help_centre',
    group: 'Support',
    label: 'Help centre',
    paths: ['/help-centre'],
    scope: 'brand',
    actions: {
      view: ['content.manage'],
      create: ['content.manage'],
      edit: ['content.manage'],
      delete: ['content.manage'],
      manage: ['content.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'site_pages',
    group: 'Support',
    label: 'Site & legal pages',
    paths: ['/content'],
    scope: 'brand',
    actions: {
      view: ['content.manage'],
      create: ['content.manage'],
      edit: ['content.manage'],
      manage: ['content.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'site_videos',
    group: 'Support',
    label: 'Site videos',
    paths: ['/site-videos'],
    scope: 'brand',
    actions: { view: ['content.manage'], edit: ['content.manage'] },
  },
  {
    // The team's own SampConnect.
    key: 'sampconnect',
    group: 'SampConnect',
    label: 'SampConnect',
    paths: ['/connect/open'],
    scope: 'any',
    actions: { view: [] },
  },
  {
    // Its own page, the accounts and the numbers. The screens below it have rights of their own.
    key: 'connect',
    group: 'SampConnect',
    label: 'SampConnect overview & accounts',
    paths: ['/connect'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    // Suspend and restore a person.
    key: 'connect_people',
    group: 'SampConnect',
    label: 'SampConnect people',
    paths: ['/connect/people'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.moderate'] },
  },
  {
    key: 'connect_panels',
    group: 'SampConnect',
    label: 'SampConnect panels',
    paths: ['/connect/panels'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_posts',
    group: 'SampConnect',
    label: 'SampConnect Community Posts',
    paths: ['/connect/community-posts'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_news',
    group: 'SampConnect',
    label: 'SampConnect Daily News',
    paths: ['/connect/news', '/connect/news/sources', '/connect/news/stories'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_ready',
    group: 'SampConnect',
    label: 'SampConnect ready-made messages',
    paths: ['/connect/ready-messages'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_legal',
    group: 'SampConnect',
    label: 'SampConnect terms and privacy',
    paths: ['/connect/legal'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_profiles',
    group: 'SampConnect',
    label: 'SampConnect profiles',
    paths: ['/connect/profiles'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_jobs',
    group: 'SampConnect',
    label: 'SampConnect jobs',
    paths: ['/connect/jobs'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage', 'connect.moderate'] },
  },
  {
    key: 'connect_games',
    group: 'SampConnect',
    label: 'SampConnect rankings & games',
    paths: ['/connect/games'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_live',
    group: 'SampConnect',
    label: 'SampConnect LIVE NOW',
    paths: ['/connect/live-now'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    // What members are told, and what makes a sound.
    key: 'connect_notifications',
    group: 'SampConnect',
    label: 'SampConnect notifications',
    paths: ['/connect/notifications'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    // What members reported, with names, photos and videos.
    key: 'connect_reports',
    group: 'SampConnect',
    label: 'SampConnect reports',
    paths: ['/connect/reports'],
    scope: 'all',
    actions: { view: ['connect.read', 'connect.moderate'], manage: ['connect.moderate'] },
  },
  {
    // The key, the main switch and the rules for everybody.
    key: 'connect_settings',
    group: 'SampConnect',
    label: 'SampConnect settings',
    paths: ['/connect/settings'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    key: 'connect_log',
    group: 'SampConnect',
    label: 'SampConnect log',
    paths: ['/connect/log'],
    scope: 'all',
    actions: { view: ['connect.read', 'audit.read'] },
  },
  {
    // Who may use SampConnect: countries, panels, member types, single members.
    key: 'connect_access',
    group: 'SampConnect',
    label: 'SampConnect Access & Eligibility',
    paths: ['/connect-access'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage'] },
  },
  {
    // Two accounts of one person: which panel opens it, and making two accounts one. Joining also joins them in MADP.
    key: 'connect_duplicates',
    group: 'SampConnect',
    label: 'SampConnect one account each',
    paths: ['/connect-duplicates'],
    scope: 'all',
    actions: { view: ['connect.read'], manage: ['connect.manage', 'identity.review'] },
  },
  {
    // Reported and removed links, with the sender's name: only for those who are ticked.
    key: 'connect_security',
    group: 'SampConnect',
    label: 'SampConnect link security',
    paths: ['/connect-security'],
    scope: 'all',
    actions: { view: ['connect.moderate'], edit: ['connect.moderate'], manage: ['connect.manage'] },
  },
  {
    key: 'library',
    group: 'SampConnect',
    label: 'Digital library books',
    paths: ['/library'],
    scope: 'all',
    actions: {
      view: ['library.read'],
      create: ['library.manage'],
      edit: ['library.manage'],
      // Archive and remove; Manage is publish, schedule and unpublish.
      delete: ['library.manage'],
      manage: ['library.manage'],
    },
  },
  {
    key: 'library_categories',
    group: 'SampConnect',
    label: 'Library genres & collections',
    paths: ['/library/categories'],
    scope: 'all',
    actions: {
      view: ['library.read'],
      create: ['library.manage'],
      edit: ['library.manage'],
      delete: ['library.manage'],
    },
  },
  {
    key: 'library_languages',
    group: 'SampConnect',
    label: 'Library languages',
    paths: ['/library/languages'],
    scope: 'all',
    actions: {
      view: ['library.read'],
      create: ['library.manage'],
      edit: ['library.manage'],
      delete: ['library.manage'],
    },
  },
  {
    key: 'library_template',
    group: 'SampConnect',
    label: 'Library upload template',
    paths: ['/library/template'],
    scope: 'all',
    actions: { view: ['library.read'], edit: ['library.manage'] },
  },
  {
    key: 'library_reports',
    group: 'SampConnect',
    label: 'Library reported books',
    paths: ['/library/reports'],
    scope: 'all',
    actions: { view: ['library.read'], manage: ['library.manage'] },
  },
  {
    key: 'library_history',
    group: 'SampConnect',
    label: 'Library history',
    paths: ['/library/history'],
    scope: 'all',
    actions: { view: ['library.read'] },
  },
  {
    key: 'language_universe',
    group: 'SampConnect',
    label: 'Language Universe courses',
    paths: ['/languages'],
    scope: 'all',
    actions: {
      view: ['languages.read'],
      create: ['languages.manage'],
      edit: ['languages.manage'],
      delete: ['languages.manage'],
      // Manage is publish, take off, load a prepared course and the switches.
      manage: ['languages.manage'],
    },
  },
  {
    // For somebody who knows the language: says whether an entry or a voice is right, and nothing else.
    key: 'language_review',
    group: 'SampConnect',
    label: 'Language Universe checking',
    paths: ['/languages/review'],
    scope: 'all',
    actions: { view: ['languages.read'], manage: ['languages.manage'] },
  },
  {
    key: 'language_files',
    group: 'SampConnect',
    label: 'Language Universe import & export',
    paths: ['/languages/files'],
    scope: 'all',
    actions: {
      view: ['languages.read'],
      create: ['languages.manage'],
      export: ['export.read', 'languages.read'],
    },
  },
  {
    key: 'language_reports',
    group: 'SampConnect',
    label: 'Language Universe reports',
    paths: ['/languages/reports'],
    scope: 'all',
    actions: { view: ['languages.read'], manage: ['languages.manage'] },
  },
  {
    key: 'language_history',
    group: 'SampConnect',
    label: 'Language Universe history',
    paths: ['/languages/history'],
    scope: 'all',
    actions: { view: ['languages.read'] },
  },
  {
    key: 'benefits',
    group: 'SampConnect',
    label: 'Rewards & benefits: numbers',
    paths: ['/benefits'],
    scope: 'all',
    actions: { view: ['benefits.read'], export: ['export.read'] },
  },
  {
    // Rewards, their codes and stock, categories and brands.
    key: 'benefits_rewards',
    group: 'SampConnect',
    label: 'Rewards & benefits: vouchers & offers',
    paths: ['/benefits/rewards'],
    scope: 'all',
    actions: {
      view: ['benefits.read'],
      create: ['benefits.manage'],
      edit: ['benefits.manage'],
      delete: ['benefits.manage'],
      // Tell members about a reward, upload what a partner reports.
      manage: ['benefits.manage'],
    },
  },
  {
    key: 'benefits_games',
    group: 'SampConnect',
    label: 'Rewards & benefits: scratch cards & wheels',
    paths: ['/benefits/games'],
    scope: 'all',
    actions: {
      view: ['benefits.read'],
      create: ['benefits.manage'],
      edit: ['benefits.manage'],
      delete: ['benefits.manage'],
    },
  },
  {
    key: 'benefits_orders',
    group: 'SampConnect',
    label: 'Rewards & benefits: requests & history',
    paths: ['/benefits/orders'],
    scope: 'all',
    actions: {
      view: ['benefits.read', 'members.read'],
      manage: ['benefits.manage'],
      export: ['export.read', 'export.pii'],
    },
  },
  {
    // What brings SampCoins, the limits, and trying new rules out.
    key: 'benefits_rules',
    group: 'SampConnect',
    label: 'Rewards & benefits: how SampCoins are earned',
    paths: ['/benefits/rules'],
    scope: 'all',
    actions: { view: ['benefits.read'], edit: ['benefits.manage'] },
  },
  {
    // Rank names, ratings and emblems, streak titles, achievements.
    key: 'benefits_ranks',
    group: 'SampConnect',
    label: 'Rewards & benefits: ranks & achievements',
    paths: ['/benefits/ranks'],
    scope: 'all',
    actions: { view: ['benefits.read'], edit: ['benefits.manage'] },
  },
  {
    key: 'benefits_settings',
    group: 'SampConnect',
    label: 'Rewards & benefits: settings',
    paths: ['/benefits/settings'],
    scope: 'all',
    actions: { view: ['benefits.read'], edit: ['benefits.manage'] },
  },
  {
    key: 'support_inbox',
    group: 'Automated support',
    label: 'Support inbox',
    paths: ['/auto-support'],
    scope: 'brand',
    actions: { view: ['support.read', 'support.reply'], edit: ['support.reply'], manage: ['support.manage'] },
  },
  {
    key: 'support_control',
    group: 'Automated support',
    label: 'Automation control',
    paths: ['/auto-support/control'],
    scope: 'all',
    actions: { view: ['support.read'], manage: ['support.automation', 'support.manage'] },
  },
  {
    key: 'support_intents',
    group: 'Automated support',
    label: 'Intents & keywords',
    paths: ['/auto-support/bank'],
    scope: 'all',
    actions: {
      view: ['support.read'],
      create: ['support.manage'],
      edit: ['support.manage'],
      delete: ['support.automation', 'support.manage'],
    },
  },
  {
    key: 'support_rules',
    group: 'Automated support',
    label: 'Support rules',
    paths: ['/auto-support/rules'],
    scope: 'all',
    actions: { view: ['support.read'], edit: ['support.manage'] },
  },
  {
    key: 'support_templates',
    group: 'Automated support',
    label: 'Reply templates',
    paths: ['/auto-support/templates'],
    scope: 'all',
    actions: { view: ['support.read'], edit: ['support.manage'] },
  },
  {
    key: 'support_answers',
    group: 'Automated support',
    label: 'Help Centre answers',
    paths: ['/auto-support/faq'],
    scope: 'all',
    actions: { view: ['support.read'], create: ['support.manage'], edit: ['support.manage'] },
  },
  {
    key: 'support_limits',
    group: 'Automated support',
    label: 'Auto-action limits',
    paths: ['/auto-support/limits'],
    scope: 'all',
    actions: { view: ['support.read'], manage: ['support.automation'] },
  },
  {
    key: 'support_reports',
    group: 'Automated support',
    label: 'Support reports',
    paths: ['/auto-support/reports'],
    scope: 'all',
    actions: { view: ['reports.read', 'support.read'], manage: ['support.manage'] },
  },
  {
    key: 'support_import',
    group: 'Automated support',
    label: 'Import & launch check',
    paths: ['/auto-support/import'],
    scope: 'all',
    actions: { view: ['support.read'], manage: ['support.manage'] },
  },
  {
    key: 'support_settings',
    group: 'Automated support',
    label: 'Support settings',
    paths: ['/auto-support/settings'],
    scope: 'all',
    actions: {
      view: ['support.automation', 'support.read'],
      create: ['support.manage'],
      edit: ['support.manage'],
      manage: ['support.automation', 'support.manage'],
    },
  },
  {
    key: 'mappings',
    group: 'Data',
    label: 'Mapping workbench',
    paths: ['/mappings'],
    scope: 'all',
    actions: {
      view: ['mappings.review'],
      create: ['mappings.review'],
      edit: ['mappings.review'],
      manage: ['mappings.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'freshness',
    group: 'Data',
    label: 'Profile freshness',
    paths: ['/freshness'],
    scope: 'all',
    actions: {
      view: ['audience.counts.read', 'dashboard.read', 'panellists.read', 'questions.read'],
      create: ['communications.manage', 'loyalty.reconcile'],
      manage: ['loyalty.reconcile', 'questions.write'],
      export: ['export.read'],
    },
  },
  {
    key: 'verification',
    group: 'Data',
    label: 'Verification & quality',
    paths: ['/verification'],
    scope: 'brand',
    actions: {
      view: ['panellists.read', 'questions.read', 'verification.read'],
      create: ['communications.manage', 'verification.review'],
      edit: ['verification.review'],
      manage: ['verification.review'],
      export: ['export.read'],
    },
  },
  {
    key: 'connectors',
    group: 'Data',
    label: 'Connectors & sync',
    paths: ['/connectors'],
    scope: 'all',
    actions: { view: ['connectors.read'], manage: ['imports.run'], export: ['export.read'] },
  },
  {
    key: 'panels',
    group: 'Data',
    label: 'Panels',
    paths: ['/panels'],
    scope: 'all',
    superAdminOnly: true,
    actions: {
      view: [],
      create: ['connectors.read'],
      edit: ['connectors.read'],
      delete: ['connectors.read'],
      manage: ['connectors.read'],
    },
  },
  {
    key: 'networks',
    group: 'Data',
    label: 'Networks',
    paths: ['/networks'],
    scope: 'all',
    superAdminOnly: true,
    actions: {
      view: ['connectors.read'],
      create: ['connectors.read'],
      manage: ['connectors.read'],
      export: ['export.read'],
    },
  },
  {
    key: 'panel_connections',
    group: 'Data',
    label: 'Panel connections',
    paths: ['/panel-connections'],
    scope: 'all',
    superAdminOnly: true,
    actions: { view: ['connectors.read'], manage: ['connectors.read'] },
  },
  {
    key: 'campaigns',
    group: 'Engagement',
    label: 'Engagement studio',
    paths: ['/communications'],
    scope: 'all',
    actions: {
      view: ['communications.read'],
      create: ['communications.manage'],
      edit: ['communications.manage'],
      manage: ['communications.approve', 'communications.manage'],
    },
  },
  {
    key: 'mailers',
    group: 'Engagement',
    label: 'Mailer library',
    paths: ['/communications/mailers'],
    scope: 'brand',
    actions: { view: ['communications.read'], edit: ['communications.manage'], export: ['export.read'] },
  },
  {
    key: 'automations',
    group: 'Engagement',
    label: 'Lifecycle automations',
    paths: ['/communications/automations'],
    scope: 'all',
    actions: {
      view: ['communications.read'],
      create: ['communications.manage'],
      edit: ['communications.manage'],
      manage: ['communications.approve', 'communications.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'sending',
    group: 'Engagement',
    label: 'Sending control',
    paths: ['/communications/sending'],
    scope: 'all',
    actions: {
      view: ['communications.manage', 'communications.read'],
      manage: ['communications.approve', 'panellists.read'],
    },
  },
  {
    key: 'reminders',
    group: 'Engagement',
    label: 'Auto reminders',
    paths: ['/communications/reminders'],
    scope: 'brand',
    actions: { view: ['communications.read'], edit: ['communications.manage'], manage: ['brands.manage'] },
  },
  {
    key: 'loyalty',
    group: 'Loyalty',
    label: 'Loyalty ledger',
    paths: ['/loyalty'],
    scope: 'all',
    actions: { view: ['loyalty.read'], manage: ['loyalty.approve', 'loyalty.reconcile'] },
  },
  {
    key: 'supply360',
    group: 'Supply360',
    label: 'Supply360 console',
    paths: ['/supply360'],
    scope: 'all',
    actions: {
      view: ['panellists.read', 'service_clients.manage'],
      create: ['service_clients.manage'],
      manage: ['service_clients.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'consent',
    group: 'Governance',
    label: 'Consent & preferences',
    paths: ['/consent'],
    scope: 'all',
    actions: { view: ['consent.read'], edit: ['consent.manage'], export: ['export.read'] },
  },
  {
    key: 'privacy',
    group: 'Governance',
    label: 'Privacy requests',
    paths: ['/privacy'],
    scope: 'all',
    actions: {
      view: ['privacy.read'],
      create: ['privacy.request'],
      manage: ['privacy.execute'],
      export: ['export.read', 'privacy.execute'],
    },
  },
  {
    key: 'audit',
    group: 'Governance',
    label: 'Security audit',
    paths: ['/audit'],
    scope: 'brand',
    actions: { view: ['audit.read'], export: ['audit.read', 'export.read'] },
  },
  {
    key: 'users',
    group: 'Governance',
    label: 'Users',
    paths: ['/users', '/admins'],
    scope: 'all',
    actions: {
      view: ['admins.manage', 'roles.manage'],
      create: ['admins.manage'],
      edit: ['admins.manage'],
      delete: ['admins.manage'],
      manage: ['admins.manage', 'roles.manage'],
      export: ['export.read'],
    },
  },
  {
    key: 'sessions',
    group: 'Governance',
    label: 'Sessions & tokens',
    paths: ['/sessions'],
    scope: 'all',
    actions: { view: ['admins.manage'], manage: ['admins.manage'] },
  },
  {
    key: 'brands',
    group: 'Governance',
    label: 'Brands & settings',
    paths: ['/brands'],
    scope: 'any',
    actions: { view: ['brands.manage'], edit: ['brands.manage'] },
  },
  {
    key: 'switches',
    group: 'Governance',
    label: 'Feature switches',
    paths: ['/switches'],
    scope: 'brand',
    superAdminOnly: true,
    actions: { view: ['switches.read'], manage: [], export: ['export.read'] },
  },
] as const satisfies readonly SectionDef[];

export type SectionKey = (typeof DEFS)[number]['key'];
export const SECTIONS: readonly (SectionDef & { key: SectionKey })[] = DEFS;
export const SECTION_KEYS = DEFS.map((d) => d.key) as [SectionKey, ...SectionKey[]];
export const SectionKey = z.enum(SECTION_KEYS);
const BY_KEY = new Map<string, SectionDef>(SECTIONS.map((s) => [s.key, s]));
export const sectionOf = (key: string) => BY_KEY.get(key);

/** Rights that reach across sections and are sensitive, so each has its own switch and none is on by default. */
export const SPECIAL_RIGHTS: { permission: Permission; label: string; hint: string }[] = [
  {
    permission: 'pii.view',
    label: 'Show full contact details',
    hint: 'E-mail, phone and date of birth on members and tickets. Each view is logged.',
  },
  {
    permission: 'panellists.pii.read',
    label: 'Show contact details in the Panellist directory',
    hint: 'Each view is logged.',
  },
  {
    permission: 'health.sensitive.read',
    label: 'See health answers',
    hint: 'MyHealthOpinions answers about illness and treatment.',
  },
  { permission: 'payments.view', label: 'See payment details', hint: 'Account numbers and UPI ids.' },
  {
    permission: 'members.impersonate',
    label: 'Sign in as a member',
    hint: 'Read-only, needs a reason and is logged.',
  },
  {
    permission: 'export.pii',
    label: 'Download files with personal data',
    hint: 'Without it, only files without names and contacts.',
  },
  {
    permission: 'switches.flip',
    label: 'Turn live sending, money and legal switches',
    hint: 'Also needs Manage on that section.',
  },
];
const SPECIAL = SPECIAL_RIGHTS.map((s) => s.permission) as [Permission, ...Permission[]];

/**
 * The rights chosen for a role or for one user. A section that is not listed is hidden. A locked section keeps its
 * actions for the day it is unlocked, shows a padlock in the menu and opens nothing.
 */
export const AccessMatrix = z
  .object({
    sections: z.partialRecord(SectionKey, z.array(AccessAction).max(6)).superRefine((sections, ctx) => {
      for (const [key, actions] of Object.entries(sections)) {
        const def = sectionOf(key)!;
        const stray = actions.filter((a) => !def.actions[a]);
        if (stray.length)
          ctx.addIssue({ code: 'custom', message: `${def.label} has no "${stray.join(', ')}"` });
        if (actions.length && !actions.includes('view'))
          ctx.addIssue({ code: 'custom', message: `${def.label} needs View before anything else` });
      }
    }),
    locked: z.array(SectionKey).max(SECTION_KEYS.length).default([]),
    special: z.array(z.enum(SPECIAL)).max(SPECIAL.length).default([]),
  })
  .refine((m) => Object.values(m.sections).some((a) => a?.length), 'Choose at least one section');
export type AccessMatrix = z.infer<typeof AccessMatrix>;

export type SectionState = 'open' | 'locked' | 'hidden';

/** The section a console path belongs to (`/members/12` is Members), or null for screens open to everyone. */
export function sectionForPath(path: string): SectionDef | null {
  const p = path.split(/[?#]/)[0]!.replace(/(.)\/+$/, '$1');
  let best: SectionDef | null = null;
  let len = 0;
  for (const s of SECTIONS)
    for (const x of s.paths)
      if ((p === x || (x !== '/' && p.startsWith(`${x}/`))) && x.length > len) {
        best = s;
        len = x.length;
      }
  return best;
}

/** The permissions a right in a section carries. */
export const permissionsOf = (key: string, actions: readonly AccessAction[]): Permission[] => [
  ...new Set(actions.flatMap((a) => sectionOf(key)?.actions[a] ?? [])),
];

/** Everything a section offers. */
export const allActions = (key: string) => Object.keys(sectionOf(key)?.actions ?? {}) as AccessAction[];

/** The matrix that opens every section with every action, and no special right. */
export const fullMatrix = (): AccessMatrix => ({
  sections: Object.fromEntries(SECTIONS.map((s) => [s.key, allActions(s.key)])),
  locked: [],
  special: [],
});

/** What a section is for an admin on one panel. `full` rights follow the role's permissions instead. */
export function sectionState(a: SectionAccess | undefined, key: string): SectionState {
  if (!a) return 'hidden';
  if (a.full || a.sections[key]?.includes('view')) return 'open';
  return a.locked.includes(key) ? 'locked' : 'hidden';
}

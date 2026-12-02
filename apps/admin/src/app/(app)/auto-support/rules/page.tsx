import type { Metadata } from 'next';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui';
import { SubNav } from '../sub-nav';
import { RulesEditor, type Rule, type RulesMeta } from './rules-editor';

export const metadata: Metadata = { title: 'Rules' };

export default async function RulesPage() {
  const [rules, meta, templates] = await Promise.all([
    api<Rule[]>('/support/config/rules'),
    api<RulesMeta>('/support/config/meta'),
    api<{ templateKey: string }[]>('/support/config/templates?panel=t2o'),
  ]);
  return (
    <>
      <PageHeader
        eyebrow="Automated support"
        title="Rules"
        description="For each topic, rules are checked in order (lowest number first) against the member's own data; the first one that fits decides the reply and any automatic fix. Every save is a new version you can restore in one click. Use the dry run to see what a member would get."
      />
      <SubNav />
      <RulesEditor
        rules={rules}
        meta={meta}
        templateKeys={[...new Set(templates.map((t) => t.templateKey))].sort()}
      />
    </>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardHeader, btn } from '@/components/ui';
import { loadConnect } from '../load';
import { ConnectionForm, RulesForm, SegmentCard } from '../settings';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'SampConnect settings' };

export default async function SettingsPage() {
  const { v, manage } = await loadConnect();
  const ro = !manage;
  return (
    <>
      <PageHeader
        eyebrow="SampConnect"
        title="SampConnect settings"
        description="The connection, the main switch and the rules for everybody."
      />
      <div className="flex flex-col gap-5">
        <ConnectionForm key={JSON.stringify(v.connection)} view={v.connection} ro={ro} />
        {v.rules ? <RulesForm key={JSON.stringify(v.rules)} view={v.rules} ro={ro} /> : null}
        <Card>
          <CardHeader
            title="Sections by member type"
            hint="Hide sections for a type. SampConnect only sees a neutral code, never the word patient or caregiver."
            action={
              <Link className={btn.secondary} href="/connect-access">
                Who may use it
              </Link>
            }
          />
          <ul className="divide-y divide-border">
            {v.segments.map((s) => (
              <SegmentCard key={`${s.key}:${s.enabled}:${s.sectionsOff.join()}`} s={s} ro={ro || !v.rules} />
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

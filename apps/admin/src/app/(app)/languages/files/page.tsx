import type { Metadata } from 'next';
import { LU_LEVELS } from '@madp/contracts';
import { PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { may } from '@/lib/access';
import type { SessionUser } from '@madp/contracts';
import { EYEBROW, loadDesk } from '../load';
import { ExportCourse, ImportFile } from './files';

export const metadata: Metadata = { title: 'Import & export' };

export default async function FilesPage() {
  const [d, me] = await Promise.all([loadDesk(), api<SessionUser>('/auth/me')]);
  const all = d.languages.map((l): [string, string] => [l.code, l.name]);
  const full = d.languages
    .filter((l) => Object.values(l.kinds).some(Boolean))
    .map((l): [string, string] => [l.code, l.name]);
  const levels = Object.entries(LU_LEVELS);
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Import & export"
        description="A whole course as one file, or a sheet of words and sentences. Nothing you import is seen by members before it is checked and published."
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {may(me, 'language_files', 'create') ? <ImportFile langs={all} levels={levels} /> : null}
        {may(me, 'language_files', 'export') ? <ExportCourse langs={full} levels={levels} /> : null}
      </div>
    </>
  );
}

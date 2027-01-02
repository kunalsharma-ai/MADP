import { sql } from 'drizzle-orm';
import {
  STUDENT_STATUS_QUESTIONS,
  STUDENT_STATUS_VALUES,
  type DataMode,
  type PanelCode,
} from '@madp/contracts';
import type { Database } from '../db/database.js';
import type { Mongo } from '../mongo/mongo.js';

export interface StudentMember {
  membershipId: string;
  personId: string;
  panel: PanelCode;
  sourceMemberId: string;
  /** When they said they are a student, as the panel knows it. */
  since: Date | null;
}

export const memberKey = (x: { panel: string; sourceMemberId: string }) => `${x.panel}|${x.sourceMemberId}`;
const list = (xs: readonly string[]) => `{${xs.map((x) => `"${x.replace(/["\\]/g, '')}"`).join(',')}}`;

/**
 * Active adult members whose employment status is Student, from their own answers on the panel. Teens, business and
 * healthcare professionals are left out, as on the panels.
 */
export async function studentMembers(
  database: Database,
  mongo: Mongo,
  dataMode: DataMode,
  panels?: readonly PanelCode[],
): Promise<StudentMember[]> {
  const on = panels ? { panel: { $in: [...panels] } } : {};
  const said = await mongo.profileAnswers
    .find(
      {
        dataMode,
        ...on,
        sourceQuestionId: { $in: [...STUDENT_STATUS_QUESTIONS] },
        values: { $in: [...STUDENT_STATUS_VALUES] },
      },
      {
        projection: {
          _id: 0,
          panel: 1,
          sourceMemberId: 1,
          sourceQuestionId: 1,
          sourceUpdatedAt: 1,
          ingestedAt: 1,
        },
      },
    )
    .toArray();
  if (!said.length) return [];
  const rank = (q: string) => (STUDENT_STATUS_QUESTIONS as readonly string[]).indexOf(q);
  const best = new Map<string, (typeof said)[number]>();
  for (const a of said) {
    const had = best.get(memberKey(a));
    if (!had || rank(a.sourceQuestionId) < rank(had.sourceQuestionId)) best.set(memberKey(a), a);
  }
  // A member with several status questions answered is what the first one says, as on the panels.
  const later = [...best.values()].filter((a) => rank(a.sourceQuestionId) > 0);
  if (later.length) {
    const first = mongo.profileAnswers.find(
      {
        dataMode,
        ...on,
        sourceMemberId: { $in: later.map((a) => a.sourceMemberId) },
        sourceQuestionId: { $in: [...STUDENT_STATUS_QUESTIONS] },
        'values.0': { $exists: true },
      },
      { projection: { _id: 0, panel: 1, sourceMemberId: 1, sourceQuestionId: 1 } },
    );
    for await (const a of first) {
      const had = best.get(memberKey(a));
      if (had && rank(a.sourceQuestionId) < rank(had.sourceQuestionId)) best.delete(memberKey(a));
    }
  }
  const all = [...best.values()];
  const { rows } = await database.db.execute<{
    m: string;
    person: string;
    panel: PanelCode;
    member: string;
  }>(sql`
    select pm.id as m, pm.master_person_id as person, pm.panel, si.source_member_id as member
    from unnest(${list(all.map((a) => a.panel))}::text[], ${list(all.map((a) => a.sourceMemberId))}::text[]) as w(panel, member)
    join source_identity si on si.data_mode = ${dataMode} and si.panel = w.panel and si.source_member_id = w.member
    join panel_membership pm on pm.source_identity_id = si.id and pm.status = 'active'
    where not exists (select 1 from category_membership cm where cm.master_person_id = pm.master_person_id and cm.panel = pm.panel
      and (cm.is_minor or cm.category in ('business_professional', 'healthcare_professional')))`);
  return rows.map((r) => {
    const a = best.get(`${r.panel}|${r.member}`)!;
    return {
      membershipId: r.m,
      personId: r.person,
      panel: r.panel,
      sourceMemberId: r.member,
      since: a.sourceUpdatedAt ?? a.ingestedAt,
    };
  });
}

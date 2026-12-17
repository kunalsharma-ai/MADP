import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { Database } from '../src/db/database.js';
import { startTestApp } from './helpers.js';

/**
 * "Prepare a reminder (draft)" on Verification & quality and the reminder on Profile freshness, for all three panels.
 * With no profile-recovery message yet, MADP drafts one from the panel's "Please check your profile" mailer (one per
 * MHO segment, each automation going only to that segment). Everything stays a draft and nothing is sent.
 */
let t: Awaited<ReturnType<typeof startTestApp>>;
const tok: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tok[who]}` });
const q = async <R extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await t.app.get(Database).db.execute<R>(query)).rows;

type Draft = {
  id: string;
  panel: string;
  trigger: string;
  status: string;
  note: string;
  templatesMade: number;
  automations: {
    id: string;
    name: string;
    versions: {
      status: string;
      config: { audience: { categories?: string[] } };
      steps: { templateVersionId: string; onlyIfIncomplete: boolean }[];
    }[];
  }[];
};

beforeAll(async () => {
  t = await startTestApp({ DEMO_POPULATION_SIZE: '30' });
  for (const role of ['data_steward', 'super_admin', 'analyst'] as const)
    tok[role] = (await t.adminToken(role)).token;
}, 120_000);
afterAll(async () => t?.stop());

const templateOf = async (versionId: string) =>
  (
    await q<{
      kind: string;
      panel: string;
      status: string;
      pack: string | null;
      template: string | null;
    }>(sql`
      select t.kind, t.panel, v.status, t.source->>'pack' as pack, t.source->>'template' as template
      from message_template_version v join message_template t on t.id = v.template_id where v.id = ${versionId}`)
  )[0]!;

describe('profile-recovery reminder drafts', () => {
  it.each([
    ['t2o', 't2o'],
    ['mfr', 'mfr-system'],
  ] as const)(
    '%s: drafts the mail from the library and one reminder for all members',
    async (panel, pack) => {
      const r = await request(t.server)
        .post('/api/v1/verification/reminder-draft')
        .set(as('super_admin'))
        .send({ panel })
        .expect(201);
      const d = r.body as Draft;
      expect(d).toMatchObject({ panel, trigger: 'incomplete_profile', templatesMade: 1 });
      expect(d.automations).toHaveLength(1);
      expect(d.note).toContain('Please check your profile');
      const v = d.automations[0]!.versions[0]!;
      expect(v.status).toBe('draft');
      expect(v.config.audience).toEqual({});
      expect(v.steps[0]!.onlyIfIncomplete).toBe(false);
      expect(await templateOf(v.steps[0]!.templateVersionId)).toEqual({
        kind: 'profile_recovery',
        panel,
        status: 'draft',
        pack,
        template: 'profile-check',
      });

      // A second press reuses the same mail instead of drafting another.
      const again = (
        await request(t.server)
          .post('/api/v1/verification/reminder-draft')
          .set(as('super_admin'))
          .send({ panel })
          .expect(201)
      ).body as Draft;
      expect(again.templatesMade).toBe(0);
      expect(again.automations[0]!.versions[0]!.steps[0]!.templateVersionId).toBe(
        v.steps[0]!.templateVersionId,
      );
    },
  );

  it('mho: one mail and one reminder per segment, each only for that segment', async () => {
    const r = await request(t.server)
      .post('/api/v1/verification/reminder-draft')
      .set(as('super_admin'))
      .send({ panel: 'mho' })
      .expect(201);
    const d = r.body as Draft;
    expect(d.templatesMade).toBe(3);
    expect(d.automations).toHaveLength(3);
    const seen = [];
    for (const a of d.automations) {
      const v = a.versions[0]!;
      const tpl = await templateOf(v.steps[0]!.templateVersionId);
      expect(tpl).toMatchObject({ kind: 'profile_recovery', panel: 'mho', template: 'profile-check' });
      seen.push([tpl.pack, v.config.audience.categories]);
    }
    expect(seen.sort()).toEqual([
      ['mho-caregiver', ['caregiver']],
      ['mho-hcp', ['healthcare_professional']],
      ['mho-patient', ['patient']],
    ]);

    // Profile freshness reuses those three mails.
    const f = (
      await request(t.server)
        .post('/api/v1/profiles/freshness/reminder-draft')
        .set(as('super_admin'))
        .send({ panel: 'mho', days: 180 })
        .expect(201)
    ).body as Draft;
    expect(f).toMatchObject({ trigger: 'stale_profile', templatesMade: 0 });
    expect(f.automations).toHaveLength(3);
  });

  it('needs the manage permission and sends nothing', async () => {
    await request(t.server)
      .post('/api/v1/verification/reminder-draft')
      .set(as('analyst'))
      .send({ panel: 't2o' })
      .expect(403);
    const [sent] = await q<{ n: string }>(
      sql`select count(*) as n from communication_event where not dry_run`,
    );
    expect(Number(sent!.n)).toBe(0);
    const [live] = await q<{ n: string }>(sql`select count(*) as n from automation where status <> 'draft'`);
    expect(Number(live!.n)).toBe(0);
  });
});

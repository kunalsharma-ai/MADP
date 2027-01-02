import { sql } from 'drizzle-orm';

/** The parent has a member account on this panel: their own, or one that carries the same e-mail. Sees `g`. */
export const isMember = sql`(g.own_account or exists (
    select 1 from source_identity x join panel_membership xm on xm.source_identity_id = x.id
    where x.data_mode = g.data_mode and x.panel = g.panel and x.email_hash = g.email_hash and xm.status = 'active'
      and not exists (select 1 from category_membership xc where xc.master_person_id = xm.master_person_id and xc.panel = xm.panel and xc.is_minor)))`;

/** Where adults join, on each panel's own site (checked in the panels' site code). Another panel: its front page. */
const SIGN_UP: Record<string, string> = { t2o: '/join/', mfr: '/sign-up', mho: '/sign-up' };

export function signUpUrl(panel: string, site: string | null | undefined): string | null {
  return site ? new URL(SIGN_UP[panel] ?? '/', site).href : null;
}

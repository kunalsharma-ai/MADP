import { BadRequestException, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { AutomationCreate, DataMode, PanelCode, StudioTemplateSource } from '@madp/contracts';
import { Database } from '../db/database.js';
import { messageTemplates, messageTemplateVersions } from '../db/schema.js';
import { AutomationService } from '../engagement/automation.service.js';
import { EngagementService } from '../engagement/engagement.service.js';
import { MailersService } from './mailers.service.js';

/** The library mailer every pack has for this (ops/mailers/profile-check.mjs). */
export const PROFILE_CHECK_MAILER = 'profile-check';

type Actor = { id: string; ip: string | null };
type Draft = Pick<AutomationCreate, 'name' | 'trigger' | 'config' | 'steps'>;

/**
 * "Please check your details" automation drafts (Verification & quality, Profile freshness). A panel that already has
 * a profile-recovery message for all its members gets one draft with it, as before. Otherwise MADP drafts a studio
 * template from each of the panel's packs' "Please check your profile" mailer and makes one automation per pack: one
 * for T2O and MFR, and one per segment for MHO (patients, caregivers, healthcare professionals), each going only to
 * that segment. Templates and automations start as drafts; nothing is sent until a second admin approves both and the
 * automation is switched on.
 */
@Injectable()
export class ProfileRecoveryDrafts {
  constructor(
    private readonly database: Database,
    private readonly mailers: MailersService,
    private readonly engagement: EngagementService,
    private readonly automations: AutomationService,
  ) {}

  async create(
    mode: DataMode,
    panel: PanelCode,
    draft: (stepTemplateVersionId: string) => Draft,
    actor: Actor,
  ) {
    const versions = await this.database.db
      .select({
        id: messageTemplateVersions.id,
        status: messageTemplateVersions.status,
        source: messageTemplates.source,
      })
      .from(messageTemplateVersions)
      .innerJoin(messageTemplates, eq(messageTemplates.id, messageTemplateVersions.templateId))
      .where(and(eq(messageTemplates.panel, panel), eq(messageTemplates.kind, 'profile_recovery')))
      .orderBy(desc(messageTemplateVersions.createdAt));
    const packs = this.mailers.packsWith(panel, PROFILE_CHECK_MAILER);
    const segmentPack = (s: unknown) => {
      const pack = (s as StudioTemplateSource | null)?.pack;
      return packs.find((p) => p.id === pack && p.category) ?? null;
    };
    const best = <T extends { status: string }>(list: T[]) =>
      list.find((v) => v.status === 'approved') ?? list[0];

    // A message for all the panel's members (made by hand, or from a pack that is not one segment's).
    const panelWide = best(versions.filter((v) => !segmentPack(v.source)));
    if (panelWide || !packs.length) {
      if (!panelWide)
        throw new BadRequestException(
          'This panel has no "profile recovery" message yet. Make one in the Mailer library first.',
        );
      const a = await this.automations.create(mode, { panel, ...draft(panelWide.id) }, actor);
      return { automations: [a], templatesMade: 0 };
    }

    const automations = [];
    let templatesMade = 0;
    for (const pack of packs) {
      let pick = best(versions.filter((v) => segmentPack(v.source)?.id === pack.id));
      if (!pick) {
        const m = this.mailers.toStudio([panel], pack.id, PROFILE_CHECK_MAILER);
        const r = await this.engagement.createFromMailer(m, actor);
        pick = { id: r.version.id, status: r.version.status, source: m.source };
        templatesMade++;
      }
      const d = draft(pick.id);
      automations.push(
        await this.automations.create(
          mode,
          {
            panel,
            ...d,
            name: pack.category
              ? `${d.name} · ${pack.title.replace(/ mailers.*$/, '')}`.slice(0, 120)
              : d.name,
            config: {
              ...d.config,
              audience: { ...d.config.audience, ...(pack.category ? { categories: [pack.category] } : {}) },
            },
          },
          actor,
        ),
      );
    }
    return { automations, templatesMade };
  }
}

/** The answer both reminder buttons give: the first automation (as before), every draft, and what to do next. */
export function reminderAnswer<A>(r: { automations: A[]; templatesMade: number }) {
  const n = r.automations.length;
  const note = [
    n === 1
      ? 'Reminder saved as a draft in Lifecycle automations.'
      : `${n} reminder drafts saved in Lifecycle automations, one per segment.`,
    r.templatesMade
      ? `The "Please check your profile" mail was drafted too (Communications → Templates); a second admin approves the mail and the reminder.`
      : 'A second admin approves it.',
    'Nothing is sent until then.',
  ].join(' ');
  return { ...r.automations[0]!, automations: r.automations, templatesMade: r.templatesMade, note };
}

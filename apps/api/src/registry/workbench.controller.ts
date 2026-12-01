import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Request } from 'express';
import { RequirePermissions, CurrentPrincipal } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Database } from '../db/database.js';
import {
  adminUsers,
  attributeDefinitions,
  auditEvents,
  mappingAssignments,
  sourceQuestionMappings,
} from '../db/schema.js';
import { Mongo } from '../mongo/mongo.js';
import { AudienceService } from '../audience/audience.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SegmentDirectory } from '../segments/segment-directory.js';
import { suggest, topicOf } from './workbench.js';

/** Options sent per question; longer lists (cities...) are cut and the full count is given. */
const OPTION_CAP = 80;

const NewAttribute = z.object({
  key: z
    .string()
    .min(3)
    .max(80)
    .regex(
      /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/,
      'Use "group.name", lower case, for example lifestyle.owns_car',
    ),
  label: z.string().trim().min(2).max(120),
  category: z.string().max(60).nullable().default(null),
  valueType: z.enum(['enum', 'multi_enum', 'text', 'number', 'date', 'boolean']),
  sensitivity: z.enum(['standard', 'personal', 'special_category']).default('standard'),
  description: z.string().max(500).default(''),
});
const Assignment = z.object({
  topic: z.string().min(1).max(120),
  /** Null takes the folder off whoever had it. */
  adminId: z.string().uuid().nullable(),
});

/**
 * The mapping workbench: every panel question with its options, how many answers it holds, rule-based suggestions
 * and who decided it, plus the common questions and the folder owners. Nothing here links anything; decisions still go
 * through `POST mappings/:id/decision`.
 */
@Controller('mappings')
export class WorkbenchController {
  constructor(
    private readonly database: Database,
    private readonly mongo: Mongo,
    private readonly audience: AudienceService,
    private readonly audit: AuditService,
    private readonly segments: SegmentDirectory,
  ) {}

  @RequirePermissions('mappings.review')
  @Get('workbench')
  async workbench() {
    const mode = this.audience.defaultMode();
    const db = this.database.db;
    const [rows, attrs, assignments, admins, history] = await Promise.all([
      db
        .select()
        .from(sourceQuestionMappings)
        .where(eq(sourceQuestionMappings.dataMode, mode))
        .orderBy(sourceQuestionMappings.panel, sourceQuestionMappings.sourceQuestionId)
        .limit(5000),
      db.query.attributeDefinitions.findMany({ orderBy: (a, { asc }) => [asc(a.key)] }),
      db.select().from(mappingAssignments).where(eq(mappingAssignments.dataMode, mode)),
      db
        .select({ id: adminUsers.id, name: adminUsers.displayName })
        .from(adminUsers)
        .where(eq(adminUsers.isActive, true))
        .orderBy(adminUsers.displayName),
      db
        .select({
          at: auditEvents.at,
          actorId: auditEvents.actorId,
          action: auditEvents.action,
          targetId: auditEvents.targetId,
          metadata: auditEvents.metadata,
        })
        .from(auditEvents)
        .where(
          and(like(auditEvents.action, 'mapping.%'), eq(auditEvents.targetType, 'source_question_mapping')),
        )
        .orderBy(desc(auditEvents.at))
        .limit(60),
    ]);

    const docs = await this.mongo.questionVersions
      .find(
        { dataMode: mode },
        {
          projection: {
            _id: 0,
            panel: 1,
            sourceQuestionId: 1,
            version: 1,
            label: 1,
            type: 1,
            sensitivity: 1,
            options: 1,
          },
        },
      )
      .toArray();
    const byVersion = new Map(docs.map((d) => [`${d.panel}|${d.sourceQuestionId}|${d.version}`, d]));

    // Answer counts per question version: a total only, never who answered.
    const counts = await this.mongo.profileAnswers
      .aggregate<{ _id: { p: string; q: string; v: number }; n: number }>([
        { $match: { dataMode: mode } },
        { $group: { _id: { p: '$panel', q: '$sourceQuestionId', v: '$questionVersion' }, n: { $sum: 1 } } },
      ])
      .toArray();
    const answers = new Map(counts.map((c) => [`${c._id.p}|${c._id.q}|${c._id.v}`, c.n]));

    const names = new Map(admins.map((a) => [a.id, a.name]));
    const missing = [
      ...new Set([...rows.map((r) => r.decidedBy), ...history.map((h) => h.actorId)].filter(Boolean)),
    ].filter((id) => !names.has(id!)) as string[];
    if (missing.length)
      for (const a of await db
        .select({ id: adminUsers.id, name: adminUsers.displayName })
        .from(adminUsers)
        .where(inArray(adminUsers.id, missing)))
        names.set(a.id, a.name);

    // What each common question already holds: the canonical values used so far and the panels linked to it.
    const known = new Map<string, Set<string>>();
    const linked = new Map<string, Record<string, number>>();
    for (const r of rows) {
      if (r.status !== 'approved' || !r.attributeKey) continue;
      const k = r.attributeKey;
      const per = linked.get(k) ?? {};
      per[r.panel] = (per[r.panel] ?? 0) + 1;
      linked.set(k, per);
      const set = known.get(k) ?? new Set<string>();
      for (const v of Object.values((r.valueMap as Record<string, string> | null) ?? {})) set.add(v);
      known.set(k, set);
    }

    const attributes = attrs.map((a) => ({
      ...a,
      knownValues: [...(known.get(a.key) ?? [])].sort(),
      linked: linked.get(a.key) ?? {},
    }));

    const items = rows.map((r) => {
      const d = byVersion.get(`${r.panel}|${r.sourceQuestionId}|${r.questionVersion}`);
      const options = d?.options ?? [];
      const open = r.status === 'pending' || r.status === 'needs_info';
      return {
        id: r.id,
        panel: r.panel,
        sourceQuestionId: r.sourceQuestionId,
        version: r.questionVersion,
        status: r.status,
        label: d?.label ?? null,
        type: d?.type ?? null,
        sensitivity: d?.sensitivity ?? null,
        options: options.slice(0, OPTION_CAP).map((o) => ({ value: o.value, label: o.label })),
        optionCount: options.length,
        answers: answers.get(`${r.panel}|${r.sourceQuestionId}|${r.questionVersion}`) ?? 0,
        topic: topicOf(r.sourceQuestionId),
        attributeKey: r.attributeKey,
        suggestedAttributeKey: r.suggestedAttributeKey,
        valueMap: (r.valueMap as Record<string, string> | null) ?? null,
        notes: r.notes,
        decidedBy: r.decidedBy ? { id: r.decidedBy, name: names.get(r.decidedBy) ?? 'Someone' } : null,
        decidedAt: r.decidedAt,
        suggestions: open
          ? suggest(
              {
                sourceQuestionId: r.sourceQuestionId,
                label: d?.label ?? null,
                suggestedAttributeKey: r.suggestedAttributeKey,
              },
              attrs,
            )
          : [],
      };
    });

    return {
      dataMode: mode,
      items,
      attributes,
      categories: this.segments.keys().map((c) => ({ key: c, label: this.segments.label(c) })),
      assignments: assignments.map((a) => ({
        topic: a.topic,
        adminId: a.adminId,
        name: names.get(a.adminId) ?? 'Someone',
      })),
      admins,
      history: history.map((h) => {
        const m = (h.metadata ?? {}) as Record<string, unknown>;
        return {
          at: h.at,
          by: h.actorId ? (names.get(h.actorId) ?? 'Someone') : 'System',
          action: h.action.replace(/^mapping\./, ''),
          mappingId: h.targetId,
          panel: (m.panel as string) ?? null,
          sourceQuestionId: (m.sourceQuestionId as string) ?? null,
          attributeKey: (m.attributeKey as string) ?? null,
        };
      }),
    };
  }

  /** A new common question, made from the workbench when no existing one fits. It links nothing by itself. */
  @RequirePermissions('mappings.review')
  @Post('attributes')
  async createAttribute(
    @Body(new ZodPipe(NewAttribute)) body: z.infer<typeof NewAttribute>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    if (body.category && !this.segments.keys().includes(body.category))
      throw new BadRequestException('Unknown category');
    const exists = await this.database.db.query.attributeDefinitions.findFirst({
      where: eq(attributeDefinitions.key, body.key),
    });
    if (exists) throw new ConflictException(`"${body.key}" already exists`);
    const [row] = await this.database.db.insert(attributeDefinitions).values(body).returning();
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: 'attribute.create',
      targetType: 'attribute_definition',
      targetId: body.key,
      after: body,
      ip: req.ip ?? null,
    });
    return row;
  }

  /** Give a topic folder to one person, or take it back. */
  @RequirePermissions('mappings.review')
  @Put('assignments')
  async assign(
    @Body(new ZodPipe(Assignment)) body: z.infer<typeof Assignment>,
    @CurrentPrincipal() p: Principal,
    @Req() req: Request,
  ) {
    const mode = this.audience.defaultMode();
    const db = this.database.db;
    const where = and(eq(mappingAssignments.dataMode, mode), eq(mappingAssignments.topic, body.topic));
    if (body.adminId) {
      const admin = await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, body.adminId) });
      if (!admin?.isActive) throw new BadRequestException('Unknown or inactive admin');
      await db
        .insert(mappingAssignments)
        .values({ dataMode: mode, topic: body.topic, adminId: body.adminId, assignedBy: p.id })
        .onConflictDoUpdate({
          target: [mappingAssignments.dataMode, mappingAssignments.topic],
          set: { adminId: body.adminId, assignedBy: p.id, assignedAt: sql`now()` },
        });
    } else await db.delete(mappingAssignments).where(where);
    await this.audit.record({
      actorId: p.id,
      actorType: 'admin',
      action: body.adminId ? 'mapping.assign' : 'mapping.unassign',
      targetType: 'mapping_topic',
      targetId: body.topic,
      metadata: { dataMode: mode, adminId: body.adminId },
      ip: req.ip ?? null,
    });
    return { ok: true };
  }
}

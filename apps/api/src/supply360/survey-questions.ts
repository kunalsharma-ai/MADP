import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, eq, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { SurveyQuestionAnswer, SurveyQuestionEvent } from '@madp/contracts';
import { AuditService } from '../audit/audit.service.js';
import { Database } from '../db/database.js';
import {
  serviceClients,
  supportDrafts,
  supportMessages,
  supportTickets,
  surveyQuestions,
} from '../db/schema.js';
import type { ServicePrincipal } from './service-auth.guard.js';
import { SurveyInvites } from './survey-invites.js';

const BATCH = 100;
const RETRY_MINUTES = [1, 5, 15, 60];

/** Takes e-mail addresses and phone numbers out of what a member wrote; Supply360 never gets them. */
export function redactContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail hidden]')
    .replace(/(\+?\d[\d\s().-]{7,}\d)/g, '[number hidden]')
    .trim();
}

/**
 * Members' questions about Supply360 surveys (29 Dec 2026). A member raises a support ticket about a survey on their
 * panel's Help page; when its `survey_ref` is the key of their Supply360 survey card (or the invitation id), the
 * question goes to Supply360 on the delivery reports address, by Supply360's own invitation id and with contacts
 * taken out, so Supply360 can tell the client. Supply360's answer comes back as a draft reply on the ticket: a MADP
 * agent reads it and sends it. MADP never sends Supply360's words to a member by itself.
 */
@Injectable()
export class SurveyQuestions {
  private readonly logger = new Logger(SurveyQuestions.name);

  constructor(
    private readonly database: Database,
    private readonly audit: AuditService,
    private readonly invites: SurveyInvites,
  ) {}

  private get db() {
    return this.database.db;
  }

  /** Called after a ticket is raised. Not a Supply360 survey, or not the member's own: nothing happens. */
  async fromTicket(ticketId: number): Promise<string | null> {
    const t = await this.db.query.supportTickets.findFirst({ where: eq(supportTickets.id, ticketId) });
    const ref = t?.surveyRef?.trim();
    if (!t || !ref || !/^[0-9a-f-]{36}$/i.test(ref)) return null;
    // The card or invitation must be this member's, on this panel.
    const { rows } = await this.db.execute<{
      client_id: string;
      invitation_id: string;
      project_ref: string;
      data_mode: string;
    }>(sql`
      select si.client_id, si.id as invitation_id, si.project_ref, si.data_mode
        from survey_invitation si
        join panel_membership pm on pm.id = si.panel_membership_id
        join source_identity sid on sid.id = pm.source_identity_id
        left join survey_card c on c.invitation_id = si.id
       where (si.id = ${ref}::uuid or c.id = ${ref}::uuid)
         and si.panel = ${t.panel} and sid.source_member_id = ${t.memberId}
       limit 1`);
    const s = rows[0];
    if (!s) return null;
    const [first] = await this.db
      .select({ body: supportMessages.body })
      .from(supportMessages)
      .where(and(eq(supportMessages.ticketId, t.id), eq(supportMessages.sender, 'member')))
      .orderBy(supportMessages.createdAt)
      .limit(1);
    const question = redactContacts(first?.body ?? '').slice(0, 1000);
    if (!question) return null;
    const [q] = await this.db
      .insert(surveyQuestions)
      .values({
        dataMode: s.data_mode as 'live' | 'demo',
        clientId: s.client_id,
        ticketId: t.id,
        invitationId: s.invitation_id,
        projectRef: s.project_ref,
        panel: t.panel,
        question,
      })
      .onConflictDoNothing()
      .returning({ id: surveyQuestions.id });
    if (!q) return null;
    await this.db.insert(supportMessages).values({
      ticketId: t.id,
      sender: 'note',
      body: 'About a Supply360 survey: the question went to Supply360 (without the member’s contacts) so the client can be told. Its answer will appear here as a draft.',
    });
    return q.id;
  }

  /** Posts new questions to each client's delivery reports address, signed like its own requests. */
  async report(now = new Date()): Promise<{ reported: number; failed: number }> {
    const out = { reported: 0, failed: 0 };
    const clients = await this.db
      .select()
      .from(serviceClients)
      .where(and(eq(serviceClients.status, 'active'), isNotNull(serviceClients.callbackUrl)));
    for (const c of clients) {
      const rows = await this.db
        .select()
        .from(surveyQuestions)
        .where(
          and(
            eq(surveyQuestions.clientId, c.id),
            isNull(surveyQuestions.reportedAt),
            lte(surveyQuestions.nextReportAt, now),
          ),
        )
        .orderBy(surveyQuestions.askedAt)
        .limit(BATCH);
      if (!rows.length) continue;
      const questions: SurveyQuestionEvent[] = rows.map((r) => ({
        eventId: `madp-question-${r.id}`,
        questionId: r.id,
        invitationId: r.invitationId,
        projectRef: r.projectRef,
        panel: r.panel,
        question: r.question,
        askedAt: r.askedAt.toISOString(),
      }));
      const error = await this.invites.post(c, { events: [], questions });
      const ids = rows.map((r) => r.id);
      if (error) {
        this.logger.warn(`Survey questions for ${c.name} wait: ${error}`);
        const tries = Math.max(...rows.map((r) => r.reportAttempts));
        const wait = RETRY_MINUTES[Math.min(tries, RETRY_MINUTES.length - 1)]!;
        await this.db.execute(sql`
          update survey_question set report_attempts = report_attempts + 1, report_error = ${error},
            next_report_at = ${new Date(now.getTime() + wait * 60_000)} where id = any(${`{${ids.join(',')}}`}::uuid[])`);
        out.failed += rows.length;
        continue;
      }
      await this.db.execute(sql`
        update survey_question set reported_at = ${now}, report_error = null where id = any(${`{${ids.join(',')}}`}::uuid[])`);
      out.reported += rows.length;
    }
    return out;
  }

  /** Supply360's answer: a draft reply on the member's ticket, for a MADP agent to send. A new answer replaces it. */
  async answer(svc: ServicePrincipal, id: string, b: SurveyQuestionAnswer) {
    const q = await this.db.query.surveyQuestions.findFirst({
      where: and(eq(surveyQuestions.id, id), eq(surveyQuestions.clientId, svc.id)),
    });
    if (!q) throw new NotFoundException('No such question');
    const answer = redactContacts(b.answer);
    const draftId = await this.db.transaction(async (tx) => {
      if (q.draftId)
        await tx
          .update(supportDrafts)
          .set({ state: 'discarded', decidedAt: new Date() })
          .where(and(eq(supportDrafts.id, q.draftId), eq(supportDrafts.state, 'pending')));
      const [d] = await tx
        .insert(supportDrafts)
        .values({
          ticketId: q.ticketId,
          subject: 'About your survey',
          body: answer,
          nextStatus: 'AGENT_REPLIED',
        })
        .returning({ id: supportDrafts.id });
      await tx.insert(supportMessages).values({
        ticketId: q.ticketId,
        sender: 'note',
        body: 'Supply360 answered the survey question. Its answer is the draft reply: read it, then send or discard it.',
      });
      await tx
        .update(surveyQuestions)
        .set({ answer, answeredAt: new Date(), draftId: d!.id })
        .where(eq(surveyQuestions.id, q.id));
      return d!.id;
    });
    await this.audit.record({
      actorId: svc.id,
      actorType: 'service',
      action: 'service.survey_question_answered',
      targetType: 'support_ticket',
      targetId: String(q.ticketId),
      metadata: { questionId: q.id, draftId },
    });
    return { questionId: q.id, state: 'draft_for_agent' as const };
  }
}

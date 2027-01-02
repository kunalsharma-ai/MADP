import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { ApiEnv } from '@madp/config';
import { API_ENV } from '../common/tokens.js';
import { SupportStore } from '../support/support-store.js';
import { ConnectParentInvites } from '../connect/connect-parents.service.js';
import { FamilyService } from '../family/family.service.js';
import { GuardianReminders } from '../panel-admin/guardian-reminders.js';
import { SurveyCards } from '../supply360/survey-cards.js';
import { SurveyQuestions } from '../supply360/survey-questions.js';
import { SurveyInvites } from '../supply360/survey-invites.js';
import { AutomationService } from './automation.service.js';
import { MailSender } from './mail-sender.js';

const SEND_EVERY_MS = 15_000;
/** Live automations are checked once an hour; a member gets each step once, so a re-run sends nothing twice. */
export const AUTOMATION_EVERY_MS = 60 * 60_000;
const LOCK_SEND = 4_206_743_001;
const LOCK_AUTOMATIONS = 4_206_743_002;
const LOCK_REPORTS = 4_206_743_003;
const LOCK_CARDS = 4_206_743_004;

/**
 * Background sending for Sending control: hands due mails to the mail server every 15 seconds and runs the live
 * automations every hour. Each job takes a Postgres advisory lock, so it runs once even with several API replicas.
 * Nothing runs by itself in tests.
 */
@Injectable()
export class MailWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('MailWorker');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private reporting = false;
  private pushing = false;
  private lastAutomations = 0;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly store: SupportStore,
    private readonly sender: MailSender,
    private readonly automations: AutomationService,
    private readonly guardians: GuardianReminders,
    private readonly invites: SurveyInvites,
    private readonly cards: SurveyCards,
    private readonly questions: SurveyQuestions,
    private readonly family: FamilyService,
    private readonly connectParents: ConnectParentInvites,
  ) {}

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), SEND_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Delivery reports to Supply360, apart from sending: a slow Supply360 never holds up mails. */
  private async report() {
    if (this.reporting) return;
    this.reporting = true;
    try {
      await this.locked(LOCK_REPORTS, async () => {
        await this.invites.syncStatuses();
        await this.invites.report();
        await this.questions.report();
      });
    } catch (e) {
      this.log.error(`Supply360 delivery reports: ${(e as Error).message}`);
    } finally {
      this.reporting = false;
    }
  }

  /** Survey cards to the panels, on their own too: a slow panel never holds up mails or reports. */
  private async pushCards() {
    if (this.pushing) return;
    this.pushing = true;
    try {
      await this.locked(LOCK_CARDS, () => this.cards.push());
    } catch (e) {
      this.log.error(`Survey cards: ${(e as Error).message}`);
    } finally {
      this.pushing = false;
    }
  }

  private async tick() {
    void this.report();
    void this.pushCards();
    if (this.busy) return;
    this.busy = true;
    try {
      if (Date.now() - this.lastAutomations >= AUTOMATION_EVERY_MS) {
        this.lastAutomations = Date.now();
        await this.locked(LOCK_AUTOMATIONS, () => this.runAutomations());
      }
      await this.locked(LOCK_SEND, async () => {
        await this.cards.stopMails();
        await this.sender.sendDue();
      });
    } catch (e) {
      this.log.error(`Mail worker: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  /** Runs every automation whose own, brand and master switches are all on. One failing never stops the others. */
  async runAutomations(now = new Date()) {
    const ids = await this.automations.liveAutomationIds();
    let queued = 0;
    for (const id of ids) {
      try {
        const r = await this.automations.run(id, false, now, { id: null, ip: null, system: true }, 'Hourly automation run');
        queued += Number((r as { queued?: number }).queued ?? 0);
      } catch (e) {
        this.log.warn(`Automation ${id}: ${(e as Error).message}`);
      }
    }
    // Guardian reminders for teen registrations (approved and Live, sending on): their own hourly run.
    try {
      queued += (await this.guardians.runLive()).queued;
    } catch (e) {
      this.log.warn(`Guardian reminders: ${(e as Error).message}`);
    }
    // New parents who left the question about surveys open: only panels whose own switch is on.
    try {
      queued += await this.family.askNewParents();
    } catch (e) {
      this.log.warn(`Question to new parents: ${(e as Error).message}`);
    }
    // The same for SampConnect: the panels send these mails themselves.
    try {
      queued += await this.connectParents.askNew();
    } catch (e) {
      this.log.warn(`SampConnect question to new parents: ${(e as Error).message}`);
    }
    return { automations: ids.length, queued };
  }

  private async locked(key: number, fn: () => Promise<unknown>) {
    const client = await this.store.pool.connect();
    try {
      const got = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) ok', [key]);
      if (!got.rows[0]?.ok) return;
      try {
        await fn();
      } finally {
        await client.query('select pg_advisory_unlock($1)', [key]);
      }
    } finally {
      client.release();
    }
  }
}

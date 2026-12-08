import { Injectable } from '@nestjs/common';
import { SupportSnapshot, type SupportActionRequest } from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { ConnectorRegistry } from '../connectors/connector-registry.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { SAMPLE_SNAPSHOT } from './engine/context.js';
import { maskEmail } from './engine/mask.js';

/** The actor MADP names on panel calls the support engine makes by itself (no admin involved). */
export const SUPPORT_ENGINE_ACTOR = '00000000-0000-0000-0000-000000000000';

/**
 * Spec 17.2 asked for 3 s per snapshot and 5 s per action. Over the internet the panels often take longer than that
 * (Kunal, 8 Dec 2026: raise the waits that are too short), so a snapshot gets 10 s (one retry) and an action 20 s,
 * which still answers well inside the console's 50 s budget.
 */
const SNAPSHOT_MS = 10_000;
const ACTION_MS = 20_000;

export class PanelUnavailable extends Error {
  constructor(
    message: string,
    readonly code: 'not_offered' | 'timeout' | 'error' | 'bad_answer',
  ) {
    super(message);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new PanelUnavailable(`No answer within ${ms / 1000} s`, 'timeout')),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * The support engine's only way to a panel: the member snapshot and the approved actions of the Panel API Contract
 * (1.6.0, `admin.support.status` and `admin.support.actions`). A DEMO panel answers from made-up `demo-` data and
 * never changes anything, so the whole flow can be shown and tested without a live panel.
 */
@Injectable()
export class SupportPanelGateway {
  /** DEMO snapshots by `${panel}:${memberId}`, merged over the sample member (tests and the demo seed set these). */
  private readonly demo = new Map<string, Partial<SupportSnapshot>>();
  /** DEMO action answers: a code listed here fails, so the failure path can be shown. */
  private readonly demoFailing = new Set<string>();
  private readonly demoDown = new Set<string>();

  constructor(
    private readonly registry: ConnectorRegistry,
    private readonly panelAdmin: PanelAdminService,
  ) {}

  mode(panel: string): 'demo' | 'live' {
    return this.registry.get(panel).dataMode;
  }

  /** Whether the panel serves the support routes (always true for DEMO). */
  offers(panel: string): { status: boolean; actions: boolean } {
    if (this.mode(panel) === 'demo') return { status: true, actions: true };
    return {
      status: this.panelAdmin.offers(panel, 'admin.support.status'),
      actions: this.panelAdmin.offers(panel, 'admin.support.actions'),
    };
  }

  setDemoSnapshot(panel: string, memberId: string, s: Partial<SupportSnapshot> | null) {
    if (s === null) this.demo.delete(`${panel}:${memberId}`);
    else this.demo.set(`${panel}:${memberId}`, s);
  }

  setDemoFailure(panel: string, code: string, failing: boolean) {
    if (failing) this.demoFailing.add(`${panel}:${code}`);
    else this.demoFailing.delete(`${panel}:${code}`);
  }

  setDemoDown(panel: string, down: boolean) {
    if (down) this.demoDown.add(panel);
    else this.demoDown.delete(panel);
  }

  async snapshot(
    panel: string,
    memberId: string,
    surveyRef: string | null,
    redemptionRef: string | null,
  ): Promise<SupportSnapshot> {
    if (this.mode(panel) === 'demo') {
      if (this.demoDown.has(panel)) throw new PanelUnavailable('DEMO panel switched off', 'error');
      const own = this.demo.get(`${panel}:${memberId}`) ?? {};
      const base: SupportSnapshot = { ...SAMPLE_SNAPSHOT, member_id: memberId };
      if (base.survey && surveyRef) base.survey = { ...base.survey, survey_ref: surveyRef };
      if (base.redemption && redemptionRef)
        base.redemption = { ...base.redemption, redemption_ref: redemptionRef };
      return SupportSnapshot.parse({ ...base, ...own });
    }
    if (!this.offers(panel).status)
      throw new PanelUnavailable(
        `${panel.toUpperCase()} does not offer the support snapshot yet`,
        'not_offered',
      );
    const call = () =>
      withTimeout(
        this.panelAdmin.call<unknown>(panel, SUPPORT_ENGINE_ACTOR, 'GET', R.supportSnapshot(memberId), {
          survey_ref: surveyRef ?? undefined,
          redemption_ref: redemptionRef ?? undefined,
        }),
        SNAPSHOT_MS,
      );
    let raw: unknown;
    try {
      raw = await call();
    } catch {
      try {
        raw = await call();
      } catch (e) {
        throw e instanceof PanelUnavailable ? e : new PanelUnavailable((e as Error).message, 'error');
      }
    }
    const parsed = SupportSnapshot.safeParse(raw);
    if (!parsed.success)
      throw new PanelUnavailable('The panel’s snapshot is not in the contract’s shape', 'bad_answer');
    const s = parsed.data;
    // Belt and braces: a full address the panel forgot to mask is masked here.
    if (s.email_masked && !s.email_masked.includes('*')) s.email_masked = maskEmail(s.email_masked);
    if (s.redemption?.sent_to && s.redemption.sent_to.includes('@') && !s.redemption.sent_to.includes('*'))
      s.redemption.sent_to = maskEmail(s.redemption.sent_to);
    return s;
  }

  async action(panel: string, request: SupportActionRequest): Promise<{ ok: boolean; detail?: string }> {
    if (this.mode(panel) === 'demo') {
      if (this.demoDown.has(panel) || this.demoFailing.has(`${panel}:${request.action_code}`))
        return { ok: false, detail: 'DEMO: the panel refused this action' };
      return { ok: true, detail: 'DEMO: nothing was sent or credited' };
    }
    if (!this.offers(panel).actions)
      return { ok: false, detail: `${panel.toUpperCase()} does not offer support actions yet` };
    try {
      const res = await withTimeout(
        this.panelAdmin.call<{ ok?: boolean; detail?: string }>(
          panel,
          SUPPORT_ENGINE_ACTOR,
          'POST',
          R.supportAction,
          undefined,
          request,
        ),
        ACTION_MS,
      );
      return { ok: res?.ok === true, ...(res?.detail ? { detail: String(res.detail).slice(0, 500) } : {}) };
    } catch (e) {
      return { ok: false, detail: (e as Error).message.slice(0, 500) };
    }
  }
}

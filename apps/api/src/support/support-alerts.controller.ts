import { Controller, Get } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PanelCode, SupportAlertPanel, SupportAlerts } from '@madp/contracts';
import { PANEL_ADMIN_ROUTES as R } from '@madp/connectors';
import { CurrentPrincipal } from '../auth/decorators.js';
import type { Principal } from '../auth/auth.types.js';
import { hasOn } from '../auth/access.js';
import { PanelAdminService } from '../panel-admin/panel-admin.service.js';
import { SupportStore } from './support-store.js';

/** The panels' Ticket desk counts are shared by everyone for a short while, so the header does not call each panel per admin. */
const DESK_CACHE_MS = 2 * 60_000;
const DESK_TIMEOUT_MS = 8_000;
const LATEST = 5;

/** The panels where this admin may read support tickets. */
export function supportPanels(
  p: Pick<Principal, 'brands' | 'brandPermissions' | 'permissions'>,
): PanelCode[] {
  return p.brands.filter((b) => hasOn(p, b, ['support.read']));
}

/**
 * The support bell in the header (Kunal, 9 Dec 2026: "anything automation cannot solve must show for the team"): per
 * panel, Support inbox tickets that automation handed to a person (Escalated or Reopened, not solved), plus new
 * tickets on the panel's own Ticket desk. Ticket numbers, categories and counts only, never the member's words (MHO
 * tickets can hold health details). No @RequirePermissions: each admin sees only panels where they hold
 * support.read; an admin with none gets an empty list.
 */
@Controller('support/alerts')
export class SupportAlertsController {
  private readonly desk = new Map<string, { at: number; n: number | null }>();

  constructor(
    private readonly store: SupportStore,
    private readonly panel: PanelAdminService,
  ) {}

  private async deskNew(panel: PanelCode, p: Principal): Promise<number | null> {
    const teens = hasOn(p, panel, ['teen.read']);
    const key = `${panel}:${teens ? 'all' : 'noteens'}`;
    const hit = this.desk.get(key);
    if (hit && Date.now() - hit.at < DESK_CACHE_MS) return hit.n;
    let n: number | null = null;
    try {
      const r = await this.panel.call<{ counts?: Record<string, number> }>(
        panel,
        p.id,
        'GET',
        R.tickets,
        { status: 'new', ...(teens ? {} : { noTeens: 1 }) },
        undefined,
        { timeoutMs: DESK_TIMEOUT_MS },
      );
      n = r.counts?.new ?? 0;
    } catch {
      // not connected, slow or down: the bell still shows the Support inbox; the Ticket desk page says what is wrong
      n = null;
    }
    this.desk.set(key, { at: Date.now(), n });
    return n;
  }

  @Get()
  async alerts(@CurrentPrincipal() p: Principal): Promise<SupportAlerts> {
    const panels = supportPanels(p);
    if (!panels.length) return { checkedAt: new Date().toISOString(), total: 0, panels: [] };
    const list = sql.join(
      panels.map((x) => sql`${x}`),
      sql`, `,
    );
    const [counts, latest, desk] = await Promise.all([
      this.store.db.execute<{ panel: string; needs: number; breached: number; today: number }>(sql`
        select t.panel,
          count(*) filter (where t.automation_mode = 'HUMAN' and t.status in ('NEW','AUTO_REPLIED','AWAITING_MEMBER','ESCALATED','AGENT_REPLIED','REOPENED'))::int needs,
          count(*) filter (where t.automation_mode = 'HUMAN' and t.sla_breached_at is not null and t.status in ('NEW','AUTO_REPLIED','AWAITING_MEMBER','ESCALATED','AGENT_REPLIED','REOPENED'))::int breached,
          count(*) filter (where t.created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::int today
        from support_ticket t where t.panel in (${list}) and t.data_mode = 'live' group by t.panel`),
      this.store.db.execute<{
        id: number;
        panel: string;
        ticket_no: string;
        category: string;
        handoff_reason: string | null;
        priority: number;
        updated_at: Date | string;
      }>(sql`
        select id, panel, ticket_no, category, handoff_reason, priority, updated_at from (
          select t.*, row_number() over (partition by t.panel order by t.updated_at desc) rn
          from support_ticket t where t.panel in (${list}) and t.data_mode = 'live' and t.automation_mode = 'HUMAN'
            and t.status in ('ESCALATED','REOPENED')
        ) x where rn <= ${LATEST} order by updated_at desc`),
      Promise.all(panels.map((x) => this.deskNew(x, p))),
    ]);
    const byPanel = new Map(counts.rows.map((r) => [r.panel, r]));
    const out: SupportAlertPanel[] = panels.map((code, i) => {
      const c = byPanel.get(code);
      return {
        panel: code,
        needsPerson: c?.needs ?? 0,
        breached: c?.breached ?? 0,
        newToday: c?.today ?? 0,
        deskNew: desk[i] ?? null,
        latest: latest.rows
          .filter((r) => r.panel === code)
          .map((r) => ({
            id: Number(r.id),
            ticketNo: r.ticket_no,
            category: r.category,
            handoffReason: r.handoff_reason,
            priority: r.priority,
            updatedAt: new Date(r.updated_at).toISOString(),
          })),
      };
    });
    return {
      checkedAt: new Date().toISOString(),
      total: out.reduce((n, x) => n + x.needsPerson + (x.deskNew ?? 0), 0),
      panels: out,
    };
  }
}

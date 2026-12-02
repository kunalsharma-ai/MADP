/** One switch row. A missing row means ON (the default). */
export interface SwitchRow {
  scope: string;
  panel: string;
  intentCode: string;
  enabled: boolean;
  pausedUntil: Date | string | null;
  ackWhenOff: boolean;
  requireApproval: boolean;
  incidentMessage: string | null;
  incidentUntil: Date | string | null;
}

export interface Switches {
  global?: SwitchRow;
  panels: Record<string, SwitchRow>;
  /** Keyed `:R1` (every panel) or `t2o:R1` (one panel). */
  intents: Record<string, SwitchRow>;
}

/** On, or off with a timed pause that has ended (it switches back on by itself, spec 15.5). */
export const isOn = (row: SwitchRow | undefined, now = new Date()) =>
  !row || row.enabled || (row.pausedUntil != null && new Date(row.pausedUntil) <= now);

export function indexSwitches(rows: SwitchRow[]): Switches {
  const s: Switches = { panels: {}, intents: {} };
  for (const r of rows) {
    if (r.scope === 'global') s.global = r;
    else if (r.scope === 'panel') s.panels[r.panel] = r;
    else if (r.scope === 'intent') s.intents[`${r.panel}:${r.intentCode}`] = r;
  }
  return s;
}

export interface AutomationTicket {
  panel: string;
  intentCode: string | null;
  automationMode: string;
  lockedUntil: Date | string | null;
}

/** Which switch stops automation for this ticket, or null when all four are ON. */
export function automationBlocker(
  t: AutomationTicket,
  s: Switches,
  now = new Date(),
): null | 'ticket' | 'locked' | 'global' | 'panel' | 'intent' {
  if (t.automationMode !== 'AUTO') return 'ticket';
  if (t.lockedUntil && new Date(t.lockedUntil) > now) return 'locked';
  if (!isOn(s.global, now)) return 'global';
  if (!isOn(s.panels[t.panel], now)) return 'panel';
  if (t.intentCode) {
    if (!isOn(s.intents[`:${t.intentCode}`], now)) return 'intent';
    if (!isOn(s.intents[`${t.panel}:${t.intentCode}`], now)) return 'intent';
  }
  return null;
}

export const automationAllowed = (t: AutomationTicket, s: Switches, now = new Date()) =>
  automationBlocker(t, s, now) === null;

/** Approval mode: on when the panel or the intent (all panels or this panel) asks for it. */
export function approvalRequired(t: { panel: string; intentCode: string | null }, s: Switches): boolean {
  if (s.global?.requireApproval || s.panels[t.panel]?.requireApproval) return true;
  if (!t.intentCode) return false;
  return !!(
    s.intents[`:${t.intentCode}`]?.requireApproval || s.intents[`${t.panel}:${t.intentCode}`]?.requireApproval
  );
}

/** The instant acknowledgement is sent when automation is off unless a switch that is off says not to. */
export function ackWhenOff(
  t: { panel: string; intentCode: string | null },
  s: Switches,
  now = new Date(),
): boolean {
  const rows = [
    s.global,
    s.panels[t.panel],
    t.intentCode ? s.intents[`:${t.intentCode}`] : undefined,
    t.intentCode ? s.intents[`${t.panel}:${t.intentCode}`] : undefined,
  ];
  return rows.every((r) => !r || isOn(r, now) || r.ackWhenOff);
}

/** An incident message still in force for this intent (this panel first, then every panel). */
export function activeIncident(
  panel: string,
  intentCode: string,
  s: Switches,
  now = new Date(),
): string | null {
  for (const r of [s.intents[`${panel}:${intentCode}`], s.intents[`:${intentCode}`]]) {
    if (r?.incidentMessage && (!r.incidentUntil || new Date(r.incidentUntil) > now)) return r.incidentMessage;
  }
  return null;
}

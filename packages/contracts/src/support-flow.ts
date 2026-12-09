/**
 * One support flow for every panel (Kunal, 9 Dec 2026): a member's ticket is answered by automation when it can, and
 * anything automation cannot solve shows on the Ticket desk as "Needs a person", with an alert for the team.
 */

/**
 * Placeholders left in a reply that is about to go to a member: `{name}`, `{oswald}`, `{{member_first_name}}`.
 * MADP fills `{{...}}` in ready replies and the Ticket desk fills `{name}` when a ready reply is picked; anything still
 * in curly brackets when the agent presses Send is a mistake (MHO-2612-00003 went out as "Hi {oswald},"). Returns
 * each distinct leftover, in the order found; an empty list means the text is safe to send.
 */
export function unfilledPlaceholders(text: string): string[] {
  const found = new Set<string>();
  for (const m of String(text ?? '').matchAll(
    /\{\{[^{}]{0,80}\}\}|\{\{|\}\}|\{\s*[A-Za-z_][\w .-]{0,40}\s*\}/g,
  ))
    found.add(m[0]);
  return [...found];
}

/** The message an agent sees when a reply still has placeholders in it. */
export function unfilledMessage(left: string[]): string {
  return `The reply still has ${left.slice(0, 3).join(', ')}${left.length > 3 ? ' and more' : ''} in it. Write the real words (for example the member's name) or remove the brackets, then send again.`;
}

/** Why automation handed a ticket to a person, in plain words for the Ticket desk, the bell and the alert mail. */
export const HANDOFF_LABELS: Record<string, string> = {
  AUTOMATION_OFF: 'automation is switched off',
  INTENT_OFF: 'automation is off for this topic',
  SENSITIVE: 'sensitive topic',
  NO_INTENT: 'automation could not tell what the member needs',
  NOT_SOLVED_TWICE: 'member said "not solved" twice',
  RULE_ESCALATE: 'a rule sends this to the team',
  ACTION_FAILED: 'the panel action failed',
  PANEL_API_DOWN: 'the panel did not answer',
  TEMPLATE_ERROR: 'the reply could not be filled in',
  ENGINE_ERROR: 'automation error',
  FOLLOW_UP: 'member wrote again',
  REOPENED: 'member reopened it',
  REPEATED_ISSUE: 'same problem again',
  TAKEN_OVER: 'an agent took it over',
  RATE_LIMITED: 'too many tickets from this member',
};
export const handoffLabel = (r: string | null | undefined): string =>
  r ? (HANDOFF_LABELS[r] ?? r.toLowerCase().replace(/_/g, ' ')) : 'handed to the team';

/** One panel on the support bell in the header. */
export interface SupportAlertPanel {
  panel: string;
  /** Support inbox tickets automation handed to a person (Escalated or Reopened, not solved). */
  needsPerson: number;
  /** Of those, past the promised reply time. */
  breached: number;
  /** Support inbox tickets created today (India time). */
  newToday: number;
  /** New tickets on the panel's own Ticket desk; null when the panel did not answer. */
  deskNew: number | null;
  /** The newest hand-overs: numbers and categories only, never the member's words (MHO is health data). */
  latest: {
    id: number;
    ticketNo: string;
    category: string;
    handoffReason: string | null;
    priority: number;
    updatedAt: string;
  }[];
}
export interface SupportAlerts {
  checkedAt: string;
  /** needsPerson + deskNew over every panel. */
  total: number;
  panels: SupportAlertPanel[];
}

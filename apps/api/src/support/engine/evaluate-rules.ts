import { RULE_OPERATORS, type RuleCondition } from '@madp/contracts';

const DAY = 86_400_000;

export interface EngineRule {
  id: string;
  priority: number;
  conditions: RuleCondition[];
  actionCode: string | null;
  actionValue?: string | null;
  templateKey: string;
  failTemplateKey: string;
  nextStatus: string;
}

export interface TraceStep {
  ruleId: string;
  priority: number;
  matched: boolean;
  /** The first condition that was false, with the value the member's data had. */
  failed?: { field: string; op: string; value: unknown; actual: unknown };
  error?: string;
}

export const get = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);

/** A value of "$field" compares against another field of the member's data, e.g. "$redeem_threshold". */
export function resolveValue(ctx: unknown, value: unknown): unknown {
  if (typeof value === 'string' && value.startsWith('$') && value.length > 1) return get(ctx, value.slice(1));
  if (Array.isArray(value)) return value.map((v) => resolveValue(ctx, v));
  return value;
}

export function daysSince(d: unknown, now = Date.now()): number | null {
  if (d == null || d === '') return null;
  const t = new Date(String(d)).getTime();
  return Number.isFinite(t) ? Math.floor((now - t) / DAY) : null;
}

const empty = (a: unknown) => a == null || a === '' || (Array.isArray(a) && a.length === 0);
const num = (b: unknown) => (typeof b === 'number' ? b : Number(b));

type Op = (a: unknown, b: unknown, now: number) => boolean;
export const OPS: Record<(typeof RULE_OPERATORS)[number], Op> = {
  '=': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '>': (a, b) => a != null && b != null && (a as number) > (b as number),
  '<': (a, b) => a != null && b != null && (a as number) < (b as number),
  '>=': (a, b) => a != null && b != null && (a as number) >= (b as number),
  '<=': (a, b) => a != null && b != null && (a as number) <= (b as number),
  in: (a, b) => Array.isArray(b) && b.includes(a),
  not_in: (a, b) => Array.isArray(b) && !b.includes(a),
  is_empty: (a) => empty(a),
  not_empty: (a) => !empty(a),
  'days_since >': (a, b, now) => {
    const d = daysSince(a, now);
    return d != null && b != null && d > num(b);
  },
  'days_since <=': (a, b, now) => {
    const d = daysSince(a, now);
    return d != null && b != null && d <= num(b);
  },
  contains_any: (a, b) => {
    const text = ` ${String(a ?? '')} `;
    const list = Array.isArray(b) ? b : [b];
    return list.some(
      (w) => typeof w === 'string' && w.trim() !== '' && text.includes(` ${w.trim().toLowerCase()} `),
    );
  },
};

/**
 * Rules arrive sorted by priority (lowest first), already filtered by intent, panel and active. The first rule whose
 * conditions are all true wins. A broken condition is logged in the trace and counts as "no match", so a bad rule
 * never stops the engine.
 */
export function evaluateRules<R extends EngineRule>(
  rules: R[],
  ctx: unknown,
  now = Date.now(),
): { rule: R | null; trace: TraceStep[] } {
  const trace: TraceStep[] = [];
  for (const rule of rules) {
    try {
      let failed: TraceStep['failed'];
      for (const c of rule.conditions) {
        const fn = OPS[c.op as keyof typeof OPS];
        if (!fn) throw new Error(`Unknown operator "${c.op}"`);
        const actual = get(ctx, c.field);
        if (!fn(actual, resolveValue(ctx, c.value), now)) {
          failed = { field: c.field, op: c.op, value: c.value ?? null, actual: actual ?? null };
          break;
        }
      }
      if (!failed) {
        trace.push({ ruleId: rule.id, priority: rule.priority, matched: true });
        return { rule, trace };
      }
      trace.push({ ruleId: rule.id, priority: rule.priority, matched: false, failed });
    } catch (e) {
      trace.push({ ruleId: rule.id, priority: rule.priority, matched: false, error: (e as Error).message });
    }
  }
  return { rule: null, trace };
}

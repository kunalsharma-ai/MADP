'use client';

import { useMemo, useState } from 'react';
import { History, Play, Plus, Trash2 } from 'lucide-react';
import { Badge, Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { useSupportCall } from '../use-call';
import { PANEL_LABEL } from '../shared';

export interface Rule {
  id: string;
  intentCode: string;
  panelScope: string[];
  priority: number;
  conditions: { field: string; op: string; value?: unknown }[];
  actionCode: string | null;
  actionValue: string | null;
  templateKey: string;
  failTemplateKey: string;
  nextStatus: string;
  active: boolean;
  note: string;
  version: number;
  updatedAt: string;
}
export interface RulesMeta {
  intents: { code: string; name: string }[];
  ruleFields: string[];
  operators: string[];
  actions: string[];
  sample: Record<string, unknown>;
}

const NEXT = ['AUTO_REPLIED', 'AWAITING_MEMBER', 'RESOLVED_AUTO'];
const NO_VALUE = ['is_empty', 'is_not_empty'];

/** A condition value as typed: numbers, true/false and $field references stay what they are. */
function parseValue(v: string): unknown {
  const t = v.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (t.startsWith('[')) {
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  }
  return t;
}
const showValue = (v: unknown) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function RulesEditor({
  rules,
  meta,
  templateKeys,
}: {
  rules: Rule[];
  meta: RulesMeta;
  templateKeys: string[];
}) {
  const { pending, run } = useSupportCall();
  const [intent, setIntent] = useState(meta.intents[0]?.code ?? 'R1');
  const [edit, setEdit] = useState<Rule | null>(null);
  const [vals, setVals] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [versions, setVersions] = useState<
    { version: number; createdAt: string; reason: string | null }[] | null
  >(null);
  const [dry, setDry] = useState({
    panel: 't2o',
    message: '',
    snapshot: JSON.stringify({ points_balance: 820, redeem_threshold: 1000 }, null, 2),
  });
  const [dryOut, setDryOut] = useState<{
    rule: Rule | null;
    trace: {
      ruleId: string;
      matched: boolean;
      failed?: { field: string; op: string; value: unknown; actual: unknown };
    }[];
    reply: { subject: string; body: string } | null;
    replyError: string | null;
  } | null>(null);
  const list = useMemo(
    () => rules.filter((r) => r.intentCode === intent).sort((a, b) => a.priority - b.priority),
    [rules, intent],
  );
  const open = (r: Rule) => {
    setEdit(structuredClone(r));
    setVals(r.conditions.map((c) => showValue(c.value)));
    setVersions(null);
  };
  const blank = (): Rule => ({
    id: `${intent}-${(Math.max(0, ...list.filter((r) => r.priority < 90).map((r) => r.priority)) + 5).toString()}`,
    intentCode: intent,
    panelScope: Object.keys(PANEL_LABEL),
    priority: Math.max(0, ...list.filter((r) => r.priority < 90).map((r) => r.priority)) + 5,
    conditions: [],
    actionCode: null,
    actionValue: null,
    templateKey: templateKeys[0] ?? 'TPL-ESCALATED',
    failTemplateKey: 'TPL-ESCALATED',
    nextStatus: 'AUTO_REPLIED',
    active: true,
    note: '',
    version: 0,
    updatedAt: '',
  });
  const save = () => {
    if (!edit) return;
    const av = edit.actionValue?.trim() ?? '';
    run(
      'PUT',
      `/support/config/rules/${edit.id}`,
      {
        id: edit.id,
        intentCode: edit.intentCode,
        panelScope: edit.panelScope,
        priority: edit.priority,
        conditions: edit.conditions.map((c, i) =>
          NO_VALUE.includes(c.op)
            ? { field: c.field, op: c.op }
            : { field: c.field, op: c.op, value: parseValue(vals[i] ?? '') },
        ),
        actionCode: edit.actionCode || null,
        actionValue: av === '' ? null : /^\d+$/.test(av) ? Number(av) : av,
        templateKey: edit.templateKey,
        failTemplateKey: edit.failTemplateKey,
        nextStatus: edit.nextStatus,
        active: edit.active,
        note: edit.note,
        reason: reason || undefined,
      },
      { ok: `Rule ${edit.id} saved as a new version`, then: () => setEdit(null) },
    );
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="grid content-start gap-4">
        <Card>
          <div className="flex flex-wrap items-center gap-2 px-5 py-4">
            <label className="text-[12px] text-fg-3">
              Topic
              <select
                className={`${input} w-72`}
                value={intent}
                onChange={(e) => {
                  setIntent(e.target.value);
                  setEdit(null);
                  setDryOut(null);
                }}
              >
                {meta.intents.map((i) => (
                  <option key={i.code} value={i.code}>
                    {i.code} · {i.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="ml-auto" />
            <button className={btn.secondary} onClick={() => open(blank())}>
              <Plus className="size-4" aria-hidden /> New rule
            </button>
          </div>
        </Card>
        <Card>
          <CardHeader
            title={`Rules for ${intent}`}
            hint="Checked top to bottom. The last rule should have no conditions (the catch-all)."
          />
          <ol className="divide-y divide-border">
            {list.map((r) => (
              <li key={r.id}>
                <button
                  className={`grid w-full gap-1 px-5 py-3 text-left text-[13px] transition hover:bg-accent-soft/40 ${edit?.id === r.id ? 'bg-accent-soft/60' : ''}`}
                  onClick={() => open(r)}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-accent">{r.id}</span>
                    <Badge>#{r.priority}</Badge>
                    {r.actionCode ? (
                      <Badge
                        tone={
                          ['ESCALATE', 'FLAG'].includes(r.actionCode)
                            ? 'warn'
                            : r.actionCode === 'CLARIFY'
                              ? 'accent'
                              : 'teal'
                        }
                      >
                        {r.actionCode}
                      </Badge>
                    ) : null}
                    <span className="font-mono text-[11.5px] text-fg-3">{r.templateKey}</span>
                    {!r.active ? <Badge tone="warn">Off</Badge> : null}
                    <span className="ml-auto text-[11px] text-fg-3">v{r.version}</span>
                  </span>
                  <span className="text-[12px] text-fg-2">
                    {r.conditions.length
                      ? r.conditions
                          .map(
                            (c) =>
                              `${c.field} ${c.op}${c.value === undefined ? '' : ` ${showValue(c.value)}`}`,
                          )
                          .join('  AND  ')
                      : 'Always (catch-all)'}
                  </span>
                  {r.note ? <span className="text-[11.5px] text-fg-3">{r.note}</span> : null}
                </button>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <div className="grid content-start gap-4">
        {edit ? (
          <Card>
            <CardHeader
              title={edit.version ? `Edit ${edit.id}` : 'New rule'}
              hint="Fields come from the panel's status API (Pack 5). Unknown fields are refused."
            />
            <div className="grid gap-3 px-5 py-4 text-[13px]">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] text-fg-3">
                  Rule id
                  <input
                    className={input}
                    value={edit.id}
                    disabled={!!edit.version}
                    onChange={(e) => setEdit({ ...edit, id: e.target.value.toUpperCase() })}
                  />
                </label>
                <label className="text-[12px] text-fg-3">
                  Order
                  <input
                    className={input}
                    type="number"
                    value={edit.priority}
                    onChange={(e) => setEdit({ ...edit, priority: Number(e.target.value) })}
                  />
                </label>
              </div>
              <fieldset className="grid gap-2">
                <legend className="text-[12px] font-semibold">When all of these are true</legend>
                {edit.conditions.map((c, i) => (
                  <div key={i} className="grid grid-cols-[1.4fr_0.8fr_1fr_auto] gap-1.5">
                    <select
                      className={input}
                      value={c.field}
                      aria-label="Field"
                      onChange={(e) => {
                        const cs = [...edit.conditions];
                        cs[i] = { ...c, field: e.target.value };
                        setEdit({ ...edit, conditions: cs });
                      }}
                    >
                      {[...new Set([c.field, ...meta.ruleFields])].map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                    <select
                      className={input}
                      value={c.op}
                      aria-label="Operator"
                      onChange={(e) => {
                        const cs = [...edit.conditions];
                        cs[i] = { ...c, op: e.target.value };
                        setEdit({ ...edit, conditions: cs });
                      }}
                    >
                      {meta.operators.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                    <input
                      className={input}
                      aria-label="Value"
                      value={vals[i] ?? ''}
                      disabled={NO_VALUE.includes(c.op)}
                      placeholder="value or $field"
                      onChange={(e) => {
                        const v = [...vals];
                        v[i] = e.target.value;
                        setVals(v);
                      }}
                    />
                    <button
                      className={btn.ghost}
                      aria-label="Remove condition"
                      onClick={() => {
                        setEdit({ ...edit, conditions: edit.conditions.filter((_, j) => j !== i) });
                        setVals(vals.filter((_, j) => j !== i));
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                <button
                  className={btn.ghost}
                  onClick={() => {
                    setEdit({
                      ...edit,
                      conditions: [
                        ...edit.conditions,
                        { field: meta.ruleFields[0] ?? 'account_status', op: '=', value: '' },
                      ],
                    });
                    setVals([...vals, '']);
                  }}
                >
                  <Plus className="size-4" aria-hidden /> Add condition
                </button>
              </fieldset>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] text-fg-3">
                  Then do
                  <select
                    className={input}
                    value={edit.actionCode ?? ''}
                    onChange={(e) => setEdit({ ...edit, actionCode: e.target.value || null })}
                  >
                    <option value="">Reply only</option>
                    {meta.actions.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] text-fg-3">
                  Value (points or a field)
                  <input
                    className={input}
                    value={edit.actionValue ?? ''}
                    onChange={(e) => setEdit({ ...edit, actionValue: e.target.value })}
                    placeholder="survey.points_expected"
                  />
                </label>
                <label className="text-[12px] text-fg-3">
                  Reply template
                  <select
                    className={input}
                    value={edit.templateKey}
                    onChange={(e) => setEdit({ ...edit, templateKey: e.target.value })}
                  >
                    {[...new Set([edit.templateKey, ...templateKeys])].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] text-fg-3">
                  If the action fails
                  <select
                    className={input}
                    value={edit.failTemplateKey}
                    onChange={(e) => setEdit({ ...edit, failTemplateKey: e.target.value })}
                  >
                    {[...new Set([edit.failTemplateKey, ...templateKeys])].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12px] text-fg-3">
                  Ticket becomes
                  <select
                    className={input}
                    value={edit.nextStatus}
                    onChange={(e) => setEdit({ ...edit, nextStatus: e.target.value })}
                  >
                    {NEXT.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-end gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={edit.active}
                    onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
                  />{' '}
                  Rule is on
                </label>
              </div>
              <fieldset className="flex flex-wrap gap-3 text-[12px]">
                <legend className="mb-1 font-semibold">Panels</legend>
                {Object.entries(PANEL_LABEL).map(([c, n]) => (
                  <label key={c} className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={edit.panelScope.includes(c)}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          panelScope: e.target.checked
                            ? [...edit.panelScope, c]
                            : edit.panelScope.filter((x) => x !== c),
                        })
                      }
                    />{' '}
                    {n}
                  </label>
                ))}
              </fieldset>
              <label className="text-[12px] text-fg-3">
                Note
                <input
                  className={input}
                  value={edit.note}
                  onChange={(e) => setEdit({ ...edit, note: e.target.value })}
                  maxLength={500}
                />
              </label>
              <label className="text-[12px] text-fg-3">
                Why this change
                <input
                  className={input}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={255}
                  placeholder="Finance agreed the new cap"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className={btn.primary} disabled={pending || !edit.panelScope.length} onClick={save}>
                  Save as new version
                </button>
                {edit.version ? (
                  <button
                    className={btn.secondary}
                    disabled={pending}
                    onClick={() =>
                      run<{ version: number; createdAt: string; reason: string | null }[]>(
                        'GET',
                        `/support/config/versions/rule/${edit.id}`,
                        undefined,
                        { then: setVersions },
                      )
                    }
                  >
                    <History className="size-4" aria-hidden /> Versions
                  </button>
                ) : null}
                <button className={btn.ghost} onClick={() => setEdit(null)}>
                  Close
                </button>
              </div>
              {versions ? (
                <ul className="grid gap-1 border-t border-border pt-2 text-[12px]">
                  {versions.map((v) => (
                    <li key={`${v.version}-${v.createdAt}`} className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">v{v.version}</span> {fmtDate(v.createdAt)}{' '}
                      <span className="text-fg-3">{v.reason ?? ''}</span>
                      <button
                        className={`${btn.ghost} ml-auto`}
                        disabled={pending || v.version === edit.version}
                        onClick={() =>
                          run(
                            'POST',
                            `/support/config/rules/${edit.id}/restore/${v.version}`,
                            {},
                            { ok: `Restored v${v.version}`, then: () => setEdit(null) },
                          )
                        }
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Card>
        ) : null}
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Play className="size-4 text-accent" aria-hidden /> Dry run
              </span>
            }
            hint="Change any field of the sample member and see which rule fires and the reply. Nothing is sent."
          />
          <div className="grid gap-2 px-5 py-4 text-[13px]">
            <select
              className={input}
              value={dry.panel}
              onChange={(e) => setDry({ ...dry, panel: e.target.value })}
              aria-label="Panel"
            >
              {Object.entries(PANEL_LABEL).map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </select>
            <textarea
              className={`${input} min-h-36 font-mono text-[12px]`}
              value={dry.snapshot}
              onChange={(e) => setDry({ ...dry, snapshot: e.target.value })}
              aria-label="Member data (JSON)"
              spellCheck={false}
            />
            <button
              className={btn.primary}
              disabled={pending}
              onClick={() => {
                let snapshot: unknown;
                try {
                  snapshot = JSON.parse(dry.snapshot || '{}');
                } catch {
                  return void setDryOut({
                    rule: null,
                    trace: [],
                    reply: null,
                    replyError: 'The member data is not valid JSON',
                  });
                }
                run(
                  'POST',
                  '/support/config/rules/dry-run',
                  { panel: dry.panel, intentCode: intent, message: dry.message, snapshot },
                  { then: setDryOut as never, refresh: false },
                );
              }}
            >
              Run {intent}
            </button>
            {dryOut ? (
              <div className="grid gap-2 rounded-xl border border-border p-3">
                <p>
                  Fires: <strong className="font-mono">{dryOut.rule?.id ?? 'no rule'}</strong>
                </p>
                <ul className="grid gap-0.5 text-[12px]">
                  {dryOut.trace.map((s) => (
                    <li key={s.ruleId} className={s.matched ? 'font-semibold text-teal' : 'text-fg-3'}>
                      {s.ruleId}{' '}
                      {s.matched
                        ? '✓'
                        : s.failed
                          ? `✗ ${s.failed.field} ${s.failed.op} ${showValue(s.failed.value)} (was ${showValue(s.failed.actual)})`
                          : '✗'}
                    </li>
                  ))}
                </ul>
                {dryOut.reply ? (
                  <div className="rounded-lg bg-teal-soft p-2">
                    <p className="font-semibold">{dryOut.reply.subject}</p>
                    <p className="whitespace-pre-wrap text-[12.5px]">{dryOut.reply.body}</p>
                  </div>
                ) : null}
                {dryOut.replyError ? <p className="text-[12px] text-danger">{dryOut.replyError}</p> : null}
              </div>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}

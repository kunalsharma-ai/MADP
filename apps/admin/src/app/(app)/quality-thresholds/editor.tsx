'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  QUALITY_RULES,
  QualityThresholds,
  type QualityThresholdChange,
  type QualityThresholdView,
  type QualityTier,
} from '@madp/contracts';
import { Badge, Card, CardHeader, btn, fmtDate, input } from '@/components/ui';
import { decideThresholds, draftThresholds, resendThresholds } from './actions';

const label = (s: string) => s.replaceAll('_', ' ');
const PUSH: Record<string, { tone: 'teal' | 'warn' | 'danger' | 'neutral'; text: string }> = {
  applied: { tone: 'teal', text: 'Panel updated' },
  not_supported: { tone: 'warn', text: 'Saved in MADP, waiting for the panel' },
  failed: { tone: 'danger', text: 'Panel refused or unreachable' },
  unchanged: { tone: 'neutral', text: 'Only MADP numbers changed' },
};

type Form = QualityThresholds;

/** A number field that keeps what the admin types and reports a whole number (or null when empty). */
function Num({
  value,
  onChange,
  min,
  max,
  allowEmpty,
  disabled,
  ariaLabel,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  disabled?: boolean;
  ariaLabel: string;
}) {
  return (
    <input
      className={input}
      type="number"
      inputMode="numeric"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={1}
      disabled={disabled}
      value={value ?? ''}
      placeholder={allowEmpty ? 'none' : undefined}
      onChange={(e) => {
        const raw = e.target.value.trim();
        if (raw === '') return onChange(allowEmpty ? null : 0);
        const n = Math.trunc(Number(raw));
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

function Field({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-[13px]">
      <span className="font-medium">{title}</span>
      {children}
      <span className="text-xs text-fg-3">{hint}</span>
    </label>
  );
}

function diff(a: Form, b: Form): string[] {
  const out: string[] = [];
  const cmp = (name: string, x: unknown, y: unknown) => {
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${name}: ${fmtVal(x)} → ${fmtVal(y)}`);
  };
  cmp('Flag limit', a.madp.flagBelow, b.madp.flagBelow);
  cmp('New survey minimum', a.madp.surveyMinDefault, b.madp.surveyMinDefault);
  for (const r of QUALITY_RULES) cmp(`Rule “${label(r)}”`, a.madp.ruleDeltas[r], b.madp.ruleDeltas[r]);
  cmp('Scale', a.panel.scale, b.panel.scale);
  cmp('Starting score', a.panel.startScore, b.panel.startScore);
  cmp('Per finished profile', a.panel.perProfile, b.panel.perProfile);
  cmp('Per completed survey', a.panel.perSurvey, b.panel.perSurvey);
  cmp('Tiers', a.panel.tiers.map(tierText).join(', '), b.panel.tiers.map(tierText).join(', '));
  return out;
}
const tierText = (t: QualityTier) => `${t.label} ${t.min}+`;
const fmtVal = (v: unknown) => (v === null || v === undefined ? 'none' : String(v));

export function ThresholdEditor({
  view,
  meId,
  canManage,
}: {
  view: QualityThresholdView;
  meId: string;
  canManage: boolean;
}) {
  const [form, setForm] = useState<Form>(() => structuredClone(view.effective));
  const [reason, setReason] = useState('');
  const [pending, start] = useTransition();
  const waiting = view.pending[0] ?? null;
  const locked = !canManage || !!waiting;
  const changes = diff(view.effective, form);
  const parsed = QualityThresholds.safeParse(form);
  const problems = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  const panel = view.panel.toUpperCase();

  const setMadp = <K extends keyof Form['madp']>(k: K, v: Form['madp'][K]) =>
    setForm((f) => ({ ...f, madp: { ...f.madp, [k]: v } }));
  const setPanel = <K extends keyof Form['panel']>(k: K, v: Form['panel'][K]) =>
    setForm((f) => ({ ...f, panel: { ...f.panel, [k]: v } }));
  const setTier = (i: number, patch: Partial<QualityTier>) =>
    setPanel(
      'tiers',
      form.panel.tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)),
    );

  const submit = () =>
    start(async () => {
      const r = await draftThresholds(view.panel, form, reason);
      if (!r.ok) return void toast.error(r.error);
      toast.success('Sent for approval. A second admin has to approve it.');
      setReason('');
    });
  const decide = (c: QualityThresholdChange, decision: 'approve' | 'reject') =>
    start(async () => {
      const r = await decideThresholds(c.id, decision);
      if (!r.ok) return void toast.error(r.error);
      if (decision === 'reject') return void toast.success('Rejected. Nothing changed.');
      const p = r.data.pushState ? PUSH[r.data.pushState] : null;
      toast.success(`Approved. MADP uses the new numbers now.${p ? ` ${p.text}.` : ''}`);
    });
  const resend = () =>
    start(async () => {
      const r = await resendThresholds(view.panel);
      if (!r.ok) return void toast.error(r.error);
      toast[r.data.state === 'applied' ? 'success' : 'error'](PUSH[r.data.state]?.text ?? r.data.state);
    });

  const lastApproved = view.history.find((h) => h.status === 'approved') ?? null;
  const live = view.panelLive;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="px-5 py-4 text-[13px]">
            <p className="text-xs uppercase tracking-wider text-fg-3">Numbers in use</p>
            <p className="mt-1 font-semibold">
              {view.source === 'approved' ? 'Approved change' : 'Built-in values'}
            </p>
            <p className="text-xs text-fg-3">
              {lastApproved
                ? `Approved ${fmtDate(lastApproved.decidedAt)} by ${lastApproved.decidedByName ?? 'an admin'}`
                : 'Nobody has changed them yet.'}
            </p>
          </div>
        </Card>
        <Card>
          <div className="px-5 py-4 text-[13px]">
            <p className="text-xs uppercase tracking-wider text-fg-3">Panel takes MADP&apos;s numbers</p>
            <p className="mt-1 font-semibold">{view.panelTakesSettings ? 'Yes' : 'Not yet'}</p>
            <p className="text-xs text-fg-3">
              {view.panelTakesSettings
                ? `${panel} offers “Quality score settings” (contract 1.7.0).`
                : `${panel} keeps its own scale, tiers and profile/survey points until it adds “Quality score settings”.`}
            </p>
            {lastApproved?.pushState ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone={PUSH[lastApproved.pushState]?.tone ?? 'neutral'}>
                  {PUSH[lastApproved.pushState]?.text}
                </Badge>
                {canManage && lastApproved.pushState !== 'applied' && view.panelTakesSettings ? (
                  <button className={btn.ghost} disabled={pending} onClick={resend}>
                    Send again
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
        <Card>
          <div className="px-5 py-4 text-[13px]">
            <p className="text-xs uppercase tracking-wider text-fg-3">What {panel} uses right now</p>
            {live ? (
              <>
                <p className="mt-1 font-semibold">
                  0-{live.scale ?? '?'}, starts at {live.startScore ?? '?'}
                </p>
                <p className="text-xs text-fg-3">
                  {live.tiers.length ? live.tiers.map(tierText).join(' · ') : 'No tiers reported'}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-fg-3">{view.panelLiveError ?? 'Not available'}</p>
            )}
          </div>
        </Card>
      </div>

      {waiting ? (
        <Card>
          <CardHeader
            title="Waiting for a second admin"
            hint={`Drafted by ${waiting.createdByName ?? 'an admin'} on ${fmtDate(waiting.createdAt)}. Reason: ${waiting.reason}`}
            action={
              waiting.createdBy === meId ? (
                <Badge tone="warn">You drafted this; another admin decides</Badge>
              ) : canManage ? (
                <div className="flex gap-2">
                  <button
                    className={btn.primary}
                    disabled={pending}
                    onClick={() => decide(waiting, 'approve')}
                  >
                    Approve
                  </button>
                  <button
                    className={btn.secondary}
                    disabled={pending}
                    onClick={() => decide(waiting, 'reject')}
                  >
                    Reject
                  </button>
                </div>
              ) : null
            }
          />
          <ul className="grid gap-1 px-5 py-4 text-[13px]">
            {diff(view.effective, waiting.settings).map((d) => (
              <li key={d}>{d}</li>
            ))}
            {!diff(view.effective, waiting.settings).length ? (
              <li className="text-fg-3">Same as the numbers in use.</li>
            ) : null}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="MADP's numbers"
          hint="They apply in MADP as soon as a change is approved, for every panel the same way."
        />
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <Field
            title="Flag members at or below"
            hint={`Quality & referrals lists them, and the quality report counts them as flagged. Was 60.`}
          >
            <Num
              ariaLabel="Flag limit"
              value={form.madp.flagBelow}
              min={0}
              max={form.panel.scale}
              disabled={locked}
              onChange={(v) => setMadp('flagBelow', v ?? 0)}
            />
          </Field>
          <Field
            title="New survey starts with minimum score"
            hint="Filled in on the new-survey form; empty means no minimum. Each survey can still change it."
          >
            <Num
              ariaLabel="New survey minimum"
              value={form.madp.surveyMinDefault}
              allowEmpty
              min={0}
              max={form.panel.scale}
              disabled={locked}
              onChange={(v) => setMadp('surveyMinDefault', v)}
            />
          </Field>
        </div>
        <div className="border-t border-border px-5 py-4">
          <p className="text-[13px] font-medium">Points each rule suggests on the member page</p>
          <p className="text-xs text-fg-3">
            Picking a rule fills in this number. The admin can still type another one and must add a note.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            {QUALITY_RULES.map((r) => (
              <Field key={r} title={label(r)} hint={r === 'restore' ? 'Usually a plus' : 'Usually a minus'}>
                <Num
                  ariaLabel={`Points for ${label(r)}`}
                  value={form.madp.ruleDeltas[r]}
                  min={-200}
                  max={200}
                  disabled={locked}
                  onChange={(v) => setMadp('ruleDeltas', { ...form.madp.ruleDeltas, [r]: v ?? 0 })}
                />
              </Field>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={`${panel}'s numbers`}
          hint={
            view.panelTakesSettings
              ? `Sent to ${panel} when approved.`
              : `Saved in MADP and sent to ${panel} once it supports “Quality score settings”. Until then ${panel} keeps its own.`
          }
        />
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-4">
          <Field title="Scale (highest score)" hint="Was 200.">
            <Num
              ariaLabel="Scale"
              value={form.panel.scale}
              min={10}
              max={1000}
              disabled={locked}
              onChange={(v) => setPanel('scale', v ?? 0)}
            />
          </Field>
          <Field title="Starting score" hint="A new member's score. Was 100.">
            <Num
              ariaLabel="Starting score"
              value={form.panel.startScore}
              min={0}
              max={form.panel.scale}
              disabled={locked}
              onChange={(v) => setPanel('startScore', v ?? 0)}
            />
          </Field>
          <Field title="Per finished profile" hint="Added once per profile. Was 1.">
            <Num
              ariaLabel="Per finished profile"
              value={form.panel.perProfile}
              min={0}
              max={50}
              disabled={locked}
              onChange={(v) => setPanel('perProfile', v ?? 0)}
            />
          </Field>
          <Field
            title="Per completed survey"
            hint={`Added once per survey. Was ${view.defaults.panel.perSurvey}.`}
          >
            <Num
              ariaLabel="Per completed survey"
              value={form.panel.perSurvey}
              min={0}
              max={50}
              disabled={locked}
              onChange={(v) => setPanel('perSurvey', v ?? 0)}
            />
          </Field>
        </div>
        <div className="border-t border-border px-5 py-4">
          <p className="text-[13px] font-medium">Tiers, lowest first</p>
          <div className="mt-3 grid gap-2">
            {form.panel.tiers.map((t, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_110px_auto] items-center gap-2">
                <input
                  className={input}
                  aria-label="Tier name"
                  value={t.label}
                  disabled={locked}
                  onChange={(e) => setTier(i, { label: e.target.value })}
                />
                <input
                  className={input}
                  aria-label="Tier key"
                  value={t.key}
                  disabled={locked}
                  onChange={(e) =>
                    setTier(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })
                  }
                />
                <Num
                  ariaLabel="Tier starts at"
                  value={t.min}
                  min={0}
                  max={form.panel.scale}
                  disabled={locked || i === 0}
                  onChange={(v) => setTier(i, { min: v ?? 0 })}
                />
                <button
                  className={btn.ghost}
                  disabled={locked || form.panel.tiers.length <= 1}
                  onClick={() =>
                    setPanel(
                      'tiers',
                      form.panel.tiers.filter((_, k) => k !== i),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <div>
              <button
                className={btn.ghost}
                disabled={locked || form.panel.tiers.length >= 8}
                onClick={() => {
                  const last = form.panel.tiers.at(-1);
                  setPanel('tiers', [
                    ...form.panel.tiers,
                    {
                      key: `tier${form.panel.tiers.length + 1}`,
                      label: 'New tier',
                      min: Math.min(form.panel.scale, (last?.min ?? 0) + 20),
                    },
                  ]);
                }}
              >
                + Add a tier
              </button>
            </div>
          </div>
        </div>
      </Card>

      {canManage && !waiting ? (
        <Card>
          <CardHeader
            title="Send for approval"
            hint="A second admin approves or rejects. Nothing changes before that."
          />
          <div className="grid gap-3 px-5 py-4 text-[13px]">
            {changes.length ? (
              <ul className="grid gap-1">
                {changes.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-3">Change a number above first.</p>
            )}
            {problems.length ? (
              <ul className="grid gap-1 text-danger">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
            <input
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why (at least 10 characters)"
            />
            <div className="flex flex-wrap gap-2">
              <button
                className={btn.primary}
                disabled={pending || !changes.length || !!problems.length || reason.trim().length < 10}
                onClick={submit}
              >
                Send for approval
              </button>
              <button
                className={btn.secondary}
                disabled={pending}
                onClick={() => setForm(structuredClone(view.effective))}
              >
                Undo my edits
              </button>
              <button
                className={btn.ghost}
                disabled={pending}
                onClick={() => setForm(structuredClone(view.defaults))}
              >
                Start from the built-in values
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {view.history.length ? (
        <Card>
          <CardHeader
            title="Earlier changes"
            hint="Newest first. The audit log has the full old and new values."
          />
          <ul className="divide-y divide-border text-[13px]">
            {view.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                <Badge tone={h.status === 'approved' ? 'teal' : 'danger'}>{h.status}</Badge>
                {h.pushState ? (
                  <Badge tone={PUSH[h.pushState]?.tone ?? 'neutral'}>{PUSH[h.pushState]?.text}</Badge>
                ) : null}
                <span className="min-w-0 flex-1">{h.reason}</span>
                <span className="text-xs text-fg-3">
                  {h.createdByName ?? 'Admin'} → {h.decidedByName ?? 'Admin'}, {fmtDate(h.decidedAt)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

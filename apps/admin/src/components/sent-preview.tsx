'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardList, Clock3, Eye, Mail, MailOpen, XCircle } from 'lucide-react';
import type { SentMailRow, SentMailView, SentSurveyRow, SentView } from '@madp/contracts';
import { loadSent, openSentMail } from '@/app/sent-mail-actions';
import { SmallModal } from '@/components/small-modal';
import { SurveyCardLook } from '@/components/survey-card-look';
import { TopicInfo } from '@/components/screen-info';
import { Badge, PanelChip, btn, fmtDate, pill } from '@/components/ui';
import { FEATURE_HELP } from '@/lib/feature-help';

/** Whose mails: a person on every panel, one membership, or a member id on a panel. */
export interface SentTarget {
  person?: string;
  member?: string;
  panel?: string;
  who?: 'member' | 'parent';
}
type Tone = 'neutral' | 'accent' | 'teal' | 'warn' | 'danger';

const KIND: Record<string, string> = {
  campaign: 'Campaign',
  automation: 'Automation',
  manual: 'Sent by hand',
  support: 'Support',
  guardian: 'Parents',
  account: 'Account',
  supply360: 'Supply360 survey',
  panel: 'The panel itself',
};
const kindLabel = (k: string) => KIND[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const MAIL: Record<string, { label: string; tone: Tone }> = {
  sent: { label: 'Sent', tone: 'teal' },
  panel_sent: { label: 'Sent by the panel', tone: 'teal' },
  panel_failed: { label: 'Panel could not send', tone: 'danger' },
  failed: { label: 'Failed', tone: 'danger' },
  queued: { label: 'Waiting to go', tone: 'warn' },
  sending: { label: 'Going out', tone: 'warn' },
};
const mailState = (s: string) => MAIL[s] ?? { label: s.replace(/_/g, ' '), tone: 'neutral' as Tone };
const STATE: Record<string, { label: string; tone: Tone }> = {
  open: { label: 'Open, not started', tone: 'teal' },
  started: { label: 'Started', tone: 'teal' },
  review: { label: 'Finished, points wait for approval', tone: 'warn' },
  complete: { label: 'Completed', tone: 'teal' },
  terminate: { label: 'Screened out', tone: 'neutral' },
  overquota: { label: 'Quota full', tone: 'neutral' },
  rejected: { label: 'Not accepted', tone: 'danger' },
  withdrawn: { label: 'Taken off the page', tone: 'neutral' },
};

/** The button in a row. Nothing is read before it is pressed. */
export function SentPreview({
  target,
  name,
  project,
  label = 'Preview',
}: {
  target: SentTarget;
  name?: string | null;
  /** Opens on this Supply360 survey. */
  project?: { client: string; project: string };
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-[12px] font-semibold whitespace-nowrap text-accent transition hover:bg-accent hover:text-white"
        aria-label={`${label}: what ${name || 'this member'} was sent`}
      >
        <Eye className="size-3.5" aria-hidden />
        {label}
      </button>
      {open ? (
        <SentDialog target={target} name={name} project={project} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** One mail of the queue. */
export function MailPreview({ id, subject }: { id: string; subject: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={btn.ghost}
        aria-label={`Preview: ${subject}`}
      >
        <Eye className="size-4" aria-hidden /> Preview
      </button>
      {open ? (
        <SmallModal title="Mail preview" wide onClose={() => setOpen(false)}>
          <MailPane mailKey={`madp:${id}`} />
        </SmallModal>
      ) : null}
    </>
  );
}

function SentDialog({
  target,
  name,
  project,
  onClose,
}: {
  target: SentTarget;
  name?: string | null;
  project?: { client: string; project: string };
  onClose: () => void;
}) {
  const [who, setWho] = useState(target.who ?? 'member');
  const [data, setData] = useState<SentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'mails' | 'surveys'>(project ? 'surveys' : 'mails');
  const [mail, setMail] = useState<string | null>(null);
  const [survey, setSurvey] = useState<string | null>(
    project ? `${project.client}|${project.project}` : null,
  );
  const { person, member, panel } = target;
  useEffect(() => {
    let on = true;
    void loadSent({ person, member, panel, who }).then((r) => {
      if (!on) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      on = false;
    };
  }, [person, member, panel, who]);
  const swap = (w: 'member' | 'parent') => {
    setWho(w);
    setData(null);
    setError(null);
    setMail(null);
  };
  const shown = tab === 'surveys' ? data?.surveys.find((s) => keyOf(s) === survey) : undefined;
  const chosen = tab === 'mails' ? mail : survey;
  const back = () => (tab === 'mails' ? setMail(null) : setSurvey(null));
  return (
    <SmallModal title={`What ${name || 'this member'} was sent`} wide="xl" onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={pill(tab === 'mails')} onClick={() => setTab('mails')}>
          <Mail className="mr-1 inline size-3.5" aria-hidden />
          Mails {data ? `${data.mails.length}${data.more ? '+' : ''}` : ''}
        </button>
        <button type="button" className={pill(tab === 'surveys')} onClick={() => setTab('surveys')}>
          <ClipboardList className="mr-1 inline size-3.5" aria-hidden />
          Supply360 surveys {data ? data.surveys.length : ''}
        </button>
        {(data?.teen || who !== (target.who ?? 'member')) && !target.person ? (
          <span className="flex gap-1.5 border-l border-border pl-2">
            <button type="button" className={pill(who === 'member')} onClick={() => swap('member')}>
              The teen
            </button>
            <button type="button" className={pill(who === 'parent')} onClick={() => swap('parent')}>
              The parent
            </button>
          </span>
        ) : null}
        <TopicInfo {...FEATURE_HELP.sentPreview} />
      </div>
      {data?.missing.map((m) => (
        <p
          key={m.panel}
          className="mb-3 rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-[12px] text-fg-2"
        >
          <b>{m.panel.toUpperCase()}</b>{' '}
          {m.why === 'update'
            ? 'needs its new version before its own mails show here. MADP’s mails are complete.'
            : 'did not answer just now, so its own mails are missing. Close and open again in a minute.'}
        </p>
      ))}
      {error ? (
        <Note icon={<XCircle className="size-6 text-danger" aria-hidden />}>{error}</Note>
      ) : !data ? (
        <Waiting />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <ul
            className={`grid max-h-[62vh] content-start gap-2 overflow-y-auto pr-1 ${chosen ? 'hidden lg:grid' : ''}`}
          >
            {tab === 'mails'
              ? data.mails.map((m) => (
                  <Row key={m.key} on={mail === m.key} onClick={() => setMail(m.key)}>
                    <MailLine mail={m} />
                  </Row>
                ))
              : data.surveys.map((s) => (
                  <Row key={keyOf(s)} on={survey === keyOf(s)} onClick={() => setSurvey(keyOf(s))}>
                    <SurveyLine survey={s} />
                  </Row>
                ))}
            {(tab === 'mails' ? data.mails : data.surveys).length === 0 ? (
              <li className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-fg-3">
                {tab === 'mails'
                  ? 'No mail on record. Mails the panel itself sent before its update can’t be shown.'
                  : 'No Supply360 survey was sent.'}
              </li>
            ) : null}
          </ul>
          <div className={`min-w-0 ${chosen ? '' : 'hidden lg:block'}`}>
            {chosen ? (
              <button type="button" className={`${btn.ghost} mb-2 lg:hidden`} onClick={back}>
                <ArrowLeft className="size-4" aria-hidden /> Back to the list
              </button>
            ) : null}
            {tab === 'mails' && mail ? (
              <MailPane key={mail} mailKey={mail} />
            ) : shown ? (
              <SurveyPane key={keyOf(shown)} survey={shown} />
            ) : (
              <Note icon={<MailOpen className="size-6 text-accent" aria-hidden />}>
                {tab === 'mails'
                  ? 'Pick a mail on the left to see it as it was sent.'
                  : 'Pick a survey on the left to see its card, where it stands and its mail.'}
              </Note>
            )}
          </div>
        </div>
      )}
    </SmallModal>
  );
}

const keyOf = (s: SentSurveyRow) => `${s.client}|${s.project}`;

function Row({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={on}
        onClick={onClick}
        className={`grid w-full gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition ${on ? 'border-accent bg-accent-soft' : 'border-border bg-surface hover:bg-surface-2'}`}
      >
        {children}
      </button>
    </li>
  );
}

function MailLine({ mail }: { mail: SentMailRow }) {
  const s = mailState(mail.status);
  return (
    <>
      <span className="text-[13px] font-semibold break-words text-fg">{mail.subject}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <PanelChip panel={mail.panel} />
        <Badge tone={s.tone}>{s.label}</Badge>
        {mail.toParent ? <Badge tone="accent">To the parent</Badge> : null}
      </span>
      <span className="text-[12px] text-fg-3">
        {kindLabel(mail.kind)} · {fmtDate(mail.at)}
      </span>
    </>
  );
}

function SurveyLine({ survey }: { survey: SentSurveyRow }) {
  const r = reached(survey);
  return (
    <>
      <span className="text-[13px] font-semibold break-words text-fg">{survey.name ?? 'Survey'}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <PanelChip panel={survey.panel} />
        <Badge tone={r.tone}>{r.short}</Badge>
      </span>
      <span className="text-[12px] text-fg-3">Sent {fmtDate(survey.sentAt)}</span>
    </>
  );
}

function reached(s: SentSurveyRow): { short: string; long: string; tone: Tone } {
  switch (s.reached) {
    case 'yes':
      return {
        short: 'On the Surveys page',
        long: s.reachedAt
          ? `Reached the member’s Surveys page on ${fmtDate(s.reachedAt)}.`
          : 'Reached the member’s Surveys page. The time was not kept for older surveys.',
        tone: 'teal',
      };
    case 'sending':
      return { short: 'Still going out', long: 'MADP is still handing the card to the panel.', tone: 'warn' };
    case 'problem':
      return {
        short: 'Did not reach',
        long: `Did not reach the Surveys page. ${s.error ?? 'The panel gave no reason.'}`,
        tone: 'danger',
      };
    case 'no':
      return { short: 'Not on the page', long: 'The card was not put on the Surveys page.', tone: 'neutral' };
    default:
      return {
        short: 'Mail only',
        long:
          s.audience === 'parents'
            ? 'Parents get the survey by mail; they have no Surveys page.'
            : 'This survey goes by mail only: Supply360 sent no points for it.',
        tone: 'neutral',
      };
  }
}

function SurveyPane({ survey }: { survey: SentSurveyRow }) {
  const r = reached(survey);
  const state = survey.state
    ? (STATE[survey.state] ?? { label: survey.state, tone: 'neutral' as Tone })
    : null;
  const [mail, setMail] = useState<string | null>(null);
  const Icon = r.tone === 'teal' ? CheckCircle2 : r.tone === 'danger' ? XCircle : Clock3;
  const color = r.tone === 'teal' ? 'text-teal' : r.tone === 'danger' ? 'text-danger' : 'text-fg-3';
  return (
    <div className="grid gap-4">
      {survey.reached === 'none' ? null : (
        <div className="rounded-2xl border border-border bg-surface-2 p-4">
          <p className="mb-3 text-[12px] font-semibold text-fg-2">
            How the card looks on the member’s Surveys page
          </p>
          <SurveyCardLook {...survey} />
          <p className="mt-3 text-[11px] text-fg-3">
            Drawn by MADP in the panel’s style, not a photo of the member’s screen. MADP can’t know whether
            the member opened the page.
          </p>
        </div>
      )}
      <div className="flex items-start gap-3 rounded-2xl border border-border px-4 py-3">
        <Icon className={`mt-0.5 size-5 shrink-0 ${color}`} aria-hidden />
        <div className="grid justify-items-start gap-1.5 text-[13px]">
          <span className="font-medium">{r.long}</span>
          {state ? <Badge tone={state.tone}>{state.label}</Badge> : null}
          <span className="text-[12px] text-fg-3">
            Sent {fmtDate(survey.sentAt)}
            {survey.closesAt ? ` · last date ${fmtDate(survey.closesAt)}` : ''}
          </span>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold">Mails about this survey</p>
        {survey.mails.length ? (
          <div className="flex flex-wrap gap-1.5">
            {survey.mails.map((k, i) => (
              <button
                key={k}
                type="button"
                className={pill(mail === k)}
                onClick={() => setMail(mail === k ? null : k)}
              >
                {i === survey.mails.length - 1 ? 'Invitation' : `Reminder ${survey.mails.length - 1 - i}`}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-fg-3">No mail went out for it.</p>
        )}
        {mail ? (
          <div className="mt-3">
            <MailPane key={mail} mailKey={mail} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MailPane({ mailKey }: { mailKey: string }) {
  const [view, setView] = useState<SentMailView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void openSentMail(mailKey).then((r) => {
      if (!on) return;
      if (r.ok) setView(r.data);
      else setError(r.error);
    });
    return () => {
      on = false;
    };
  }, [mailKey]);
  if (error) return <Note icon={<XCircle className="size-6 text-danger" aria-hidden />}>{error}</Note>;
  if (!view) return <Waiting />;
  const s = mailState(view.status);
  return (
    <div className="overflow-hidden rounded-2xl border border-border">
      <div className="grid gap-1 border-b border-border bg-surface-2 px-4 py-3">
        <p className="text-[14px] font-semibold break-words">{view.subject}</p>
        <p className="flex flex-wrap items-center gap-2 text-[12px] text-fg-2">
          <PanelChip panel={view.panel} />
          <Badge tone={s.tone}>{s.label}</Badge>
          <span>{fmtDate(view.at)}</span>
          {view.to ? <span className="font-mono">{view.to}</span> : null}
        </p>
      </div>
      {view.html ? (
        // No scripts, no links out, no sign-in: the mail can be looked at, never acted on.
        <iframe title={view.subject} sandbox="" srcDoc={view.html} className="h-[56vh] w-full bg-white" />
      ) : (
        <p className="px-4 py-8 text-center text-[13px] text-fg-3">
          The panel keeps the content of its mails for 180 days. That time is over for this one.
        </p>
      )}
      <p className="border-t border-border px-4 py-2 text-[11px] text-fg-3">
        Links, codes and addresses are taken out, so looking at a mail changes nothing for the member.
      </p>
    </div>
  );
}

function Waiting() {
  return (
    <div className="grid gap-2" role="status" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface-2 motion-reduce:animate-none" />
      ))}
    </div>
  );
}
function Note({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-48 place-items-center content-center gap-2 rounded-2xl border border-dashed border-border px-6 py-8 text-center text-[13px] text-fg-2">
      {icon}
      <span>{children}</span>
    </div>
  );
}

import { SURVEY_MEMBER_STATUSES, type ProjectState, type SurveyMemberStatus } from '@madp/contracts';
import { Badge, fmt } from '@/components/ui';

type Tone = 'teal' | 'warn' | 'danger' | 'neutral';

export const STATUS: Record<SurveyMemberStatus, { label: string; tone: Tone; hint: string }> = {
  held: { label: 'Held', tone: 'neutral', hint: 'Kept for this project; Supply360 has not asked MADP to mail them yet.' },
  waiting: { label: 'Waiting to send', tone: 'warn', hint: 'In the mail queue: quiet hours, a switch or the daily limit.' },
  invited: { label: 'Invited', tone: 'teal', hint: 'The survey mail was sent.' },
  opened: { label: 'Opened survey', tone: 'teal', hint: 'The member opened the survey link.' },
  started: { label: 'Started', tone: 'teal', hint: 'The member started but has not finished.' },
  completed: { label: 'Completed', tone: 'teal', hint: 'The survey is complete.' },
  ended: { label: 'Ended without complete', tone: 'neutral', hint: 'Screened out, quota full or a quality check.' },
  bounced: { label: 'Bounced', tone: 'danger', hint: "The member's mailbox refused the mail." },
  not_sent: { label: 'Not sent', tone: 'danger', hint: 'No mail went to this member; the reason is shown.' },
  released: { label: 'Released', tone: 'neutral', hint: 'The hold ended before an invite.' },
};

/** The survey card on the member's own Surveys page. */
export const CARD: Record<string, { label: string; tone: Tone }> = {
  open: { label: 'Shown', tone: 'teal' },
  started: { label: 'Started', tone: 'teal' },
  review: { label: 'Finished', tone: 'warn' },
  complete: { label: 'Completed', tone: 'teal' },
  terminate: { label: 'Screened out', tone: 'neutral' },
  overquota: { label: 'Quota full', tone: 'neutral' },
  rejected: { label: 'Not accepted', tone: 'danger' },
  withdrawn: { label: 'Taken off', tone: 'neutral' },
};

const REASONS: Record<string, string> = {
  not_chosen: 'Held by an old project setting',
  points_over_limit: 'Points at or above the brand’s second-admin limit',
  opted_out: 'Opted out of e-mails',
  no_consent: 'Has not accepted the terms',
  no_email: 'No usable e-mail address',
  minor_excluded: 'Teens are never invited',
  membership_not_active: 'Account is not active',
  bounced_or_complained: 'Earlier mail bounced or was reported',
  frequency_cap_week: 'Weekly mail limit reached',
  frequency_cap_month: 'Monthly mail limit reached',
  demo_member: 'DEMO member, never e-mailed',
  survey_closed: 'The survey closes before the mail could go',
  reservation_not_active: 'The hold had ended',
  bad_link: 'The survey link was not from Supply360',
  channel_not_supported: 'SMS is not available, only e-mail',
  final_outcome: 'Already finished the survey',
  reserved_elsewhere: 'Held for another project',
  same_person: 'Already in this project through another panel',
  not_invited_yet: 'A reminder came before any invite',
  too_soon: 'Less than a day since the last mail',
  reminder_limit: 'Reminder limit reached',
  already_opened: 'Already opened the survey',
  terminate: 'Screened out',
  quota_full: 'Quota was full',
  quality_fail: 'Failed a quality check',
  duplicate: 'Duplicate entry',
  security_reject: 'Failed a security check',
  complained: 'Reported the mail as spam',
  bounced: 'Mailbox refused the mail',
  dropped: 'Dropped from the queue',
  failed: 'The mail server did not accept it',
};
export const reasonText = (r: string | null) => (r ? (REASONS[r] ?? r) : null);

/** Supply360 sends its own project id only ("s360:<id>"), never a name. */
export const projectLabel = (ref: string) => {
  const id = ref.replace(/^s360:/, '');
  return `Project ${id.length > 16 ? id.slice(0, 8) : id}`;
};
export const projectHref = (p: { clientId: string; projectRef: string }) =>
  `/supply360/projects/${p.clientId}/${encodeURIComponent(p.projectRef)}`;

/** Shown only when Supply360 stopped the project; an open one needs no badge. */
export function StateBadge({ state }: { state: ProjectState }) {
  if (state === 'open') return null;
  return <Badge tone={state === 'hold' ? 'warn' : 'neutral'}>{state === 'hold' ? 'On hold' : 'Closed'}</Badge>;
}

export function StatusCounts({ counts }: { counts: Record<SurveyMemberStatus, number> }) {
  return (
    <div className="flex max-w-md flex-wrap gap-1">
      {SURVEY_MEMBER_STATUSES.filter((s) => counts[s] > 0).map((s) => (
        <Badge key={s} tone={STATUS[s].tone}>
          {STATUS[s].label} {fmt(counts[s])}
        </Badge>
      ))}
    </div>
  );
}

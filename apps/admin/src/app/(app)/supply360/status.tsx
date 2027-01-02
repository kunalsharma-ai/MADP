import {
  SURVEY_AUDIENCE_LABELS,
  SURVEY_MEMBER_STATUSES,
  type ProjectState,
  type Supply360Project,
  type SurveyMemberStatus,
} from '@madp/contracts';
import { Badge, fmt } from '@/components/ui';

type Tone = 'teal' | 'warn' | 'danger' | 'neutral';

export const STATUS: Record<SurveyMemberStatus, { label: string; tone: Tone; hint: string }> = {
  waiting: { label: 'Waiting to send', tone: 'warn', hint: 'In the mail queue: quiet hours, a switch or the daily limit.' },
  invited: { label: 'Invited', tone: 'teal', hint: 'The survey mail was sent.' },
  opened: { label: 'Opened survey', tone: 'teal', hint: 'The member opened the survey link.' },
  started: { label: 'Started', tone: 'teal', hint: 'The member started but has not finished.' },
  completed: { label: 'Completed', tone: 'teal', hint: 'The survey is complete.' },
  ended: { label: 'Ended without complete', tone: 'neutral', hint: 'Screened out, quota full or a quality check.' },
  bounced: { label: 'Bounced', tone: 'danger', hint: "The member's mailbox refused the mail." },
  not_sent: { label: 'Not sent', tone: 'danger', hint: 'No mail went to this member; the reason is shown.' },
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
  not_chosen: 'Kept back by an old project setting',
  points_over_limit: 'Points at or above the brand’s second-admin limit',
  opted_out: 'Opted out of e-mails',
  no_consent: 'Has not accepted the terms, or the parent has not said yes to surveys',
  no_email: 'No usable e-mail address',
  minor_excluded: 'A teen in a project for adults',
  parent_not_listed: 'No teen of this parent is on the panel any more',
  teen_permission_missing: 'The parent’s permission is not active',
  teen_age: 'Not 13 to 17 years old',
  teen_survey_rejected: 'You rejected this survey for teens',
  points_needed: 'Supply360 set no points, and a teen’s dashboard card needs them',
  membership_not_active: 'Account is not active',
  bounced_or_complained: 'Earlier mail bounced or was reported',
  frequency_cap_week: 'Weekly mail limit reached',
  frequency_cap_month: 'Monthly mail limit reached',
  demo_member: 'DEMO member, never e-mailed',
  survey_closed: 'The survey closes before the mail could go',
  reservation_not_active: 'The time to invite this member had ended',
  bad_link: 'The survey link was not from Supply360',
  channel_not_supported: 'SMS is not available, only e-mail',
  final_outcome: 'Already finished the survey',
  reserved_elsewhere: 'Picked for another project',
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

/** Parents or teens, and whether a survey for teens still waits for an admin. Adults need no badge. */
export function AudienceBadges({ project }: { project: Pick<Supply360Project, 'audiences' | 'teenApproval'> }) {
  const family = project.audiences.filter((a) => a !== 'adults');
  if (!family.length) return null;
  return (
    <>
      {family.map((a) => (
        <Badge key={a} tone="accent">
          {SURVEY_AUDIENCE_LABELS[a]}
        </Badge>
      ))}
      {family.includes('teens') && project.teenApproval !== 'approved' ? (
        <Badge tone={project.teenApproval === 'rejected' ? 'danger' : 'warn'}>
          {project.teenApproval === 'rejected' ? 'Rejected for teens' : 'Needs your approval'}
        </Badge>
      ) : null}
    </>
  );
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

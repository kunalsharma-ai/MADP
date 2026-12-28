'use client';

import { assigneeLabel, type Assignee } from './assignee';

export type { Assignee };

/**
 * Assign or reassign a ticket to any admin with ticket access on this brand, or take the assignment off (Kunal,
 * 8 Dec 2026: the desk only had "Take"). The panel keeps the assignee's e-mail; MADP checks it and audits the change.
 */
export function AssignSelect({
  value,
  assignees,
  me,
  disabled,
  onAssign,
  className = 'rounded-lg border border-border bg-surface px-2 py-1 text-[12px]',
  placeholder,
  label = 'Assign to',
}: {
  value: string | null;
  assignees: Assignee[];
  me: string;
  disabled?: boolean;
  onAssign: (email: string, label: string) => void;
  className?: string;
  /** Set for a picker that starts empty (bulk actions): the first option, which assigns nothing. */
  placeholder?: string;
  label?: string;
}) {
  const current = (value ?? '').toLowerCase();
  const known = !current || assignees.some((a) => a.email === current);
  return (
    <select
      className={className}
      value={placeholder ? '' : current}
      disabled={disabled}
      aria-label={label}
      title={label}
      onChange={(e) => {
        const v = e.target.value;
        if (placeholder && v === '') return;
        const to = v === '-' ? '' : v;
        onAssign(to, to ? assigneeLabel(to, assignees, me) : 'nobody');
        if (placeholder) e.target.value = '';
      }}
    >
      {placeholder ? <option value="">{placeholder}</option> : null}
      <option value={placeholder ? '-' : ''}>Unassigned</option>
      {!known ? <option value={current}>{current} (no ticket access)</option> : null}
      {assignees.map((a) => (
        <option key={a.email} value={a.email}>
          {a.name}
          {a.email === me ? ' (you)' : ''}
        </option>
      ))}
    </select>
  );
}
